"""Stream rated games from Lichess PGN dumps to mine hard, unique Blundermate puzzles."""

from __future__ import annotations

import argparse
import io
import json
import re
import time
import urllib.request
from pathlib import Path

import chess
import chess.pgn
import zstandard

from build_puzzles import analyze_puzzle, load_raw_puzzles

DEFAULT_URL = "https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst"

HEADER_WHITE_ELO = re.compile(r'\[WhiteElo "(\d+)"\]')
HEADER_BLACK_ELO = re.compile(r'\[BlackElo "(\d+)"\]')
HEADER_SITE = re.compile(r'\[Site "([^"]+)"\]')
HEADER_GAME_URL = re.compile(r'\[GameURL "([^"]+)"\]')
HEADER_VARIANT = re.compile(r'\[Variant "([^"]+)"\]')
EVAL_RE = re.compile(r"\[%eval ([^\]]+)\]")

PLAUSIBLE_CHECK_MASKS = [
    (
        chess.BB_RANK_ATTACKS[sq][0]
        | chess.BB_FILE_ATTACKS[sq][0]
        | chess.BB_DIAG_ATTACKS[sq][0]
        | chess.BB_KNIGHT_ATTACKS[sq]
    )
    for sq in range(64)
]


def parse_eval_value(comment: str, side_to_move_is_black: bool) -> float | None:
    match = EVAL_RE.search(comment or "")
    if not match:
        return None
    raw = match.group(1).strip()
    if raw.startswith("#"):
        return None
    try:
        val = float(raw)
    except ValueError:
        return None
    # Lichess [%eval] is from White's perspective; after mirroring Black-to-move
    # positions into White-to-move, negate eval so + means player-to-move leads.
    return round(-val if side_to_move_is_black else val, 2)


def find_quick_losing_moves(board: chess.Board, max_losing: int = 2) -> list[chess.Move] | None:
    """Fast 2-ply check returning losing moves if 1..max_losing exist, else None."""
    losing: list[chess.Move] = []
    us = board.turn
    for move in board.legal_moves:
        board.push(move)
        king_sq = board.king(us)
        mask = PLAUSIBLE_CHECK_MASKS[king_sq] if king_sq is not None else 0
        has_mate = False
        for opp in board.legal_moves:
            if not (
                ((chess.BB_SQUARES[opp.to_square] | chess.BB_SQUARES[opp.from_square]) & mask)
                or opp.promotion
                or board.is_castling(opp)
                or board.is_en_passant(opp)
            ):
                continue
            board.push(opp)
            if board.is_checkmate():
                has_mate = True
                board.pop()
                break
            board.pop()
        board.pop()
        if has_mate:
            losing.append(move)
            if len(losing) > max_losing:
                return None
    return losing if losing else None


def iter_pgn_games(url: str, max_mb: int = 250):
    req = urllib.request.Request(url, headers={"User-Agent": "blundermate-miner/2.0"})
    resp = urllib.request.urlopen(req, timeout=30)
    dctx = zstandard.ZstdDecompressor()
    reader = io.TextIOWrapper(
        dctx.stream_reader(resp, read_size=131072),
        encoding="utf-8",
        errors="replace",
    )

    lines: list[str] = []
    seen_moves = False
    bytes_limit = max_mb * 1024 * 1024
    bytes_approx = 0

    for line in reader:
        bytes_approx += len(line)
        if bytes_approx > bytes_limit:
            break
        if line.startswith("[Event ") and seen_moves:
            yield "".join(lines)
            lines = [line]
            seen_moves = False
        else:
            if line.strip() and not line.startswith("["):
                seen_moves = True
            lines.append(line)

    if lines and seen_moves:
        yield "".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--target", type=int, default=180)
    parser.add_argument("--max-seconds", type=int, default=150)
    parser.add_argument("--min-elo", type=int, default=1750)
    parser.add_argument("--min-score", type=int, default=76)
    parser.add_argument("--require-eval", action="store_true", default=True)
    parser.add_argument("--append", action="store_true")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    existing_raw = load_raw_puzzles(root / "raw_data")
    seen_fens: set[str] = set()
    for p in existing_raw:
        b = chess.Board(p["fen"])
        seen_fens.add(b.fen())
        seen_fens.add(b.mirror().fen())

    quotas = {
        "En Passant Blunder": 30,
        "Castling Blunder": 30,
        "Blocked Defender": 50,
        "Unpinned Mater": 50,
        "Backfire Check": 50,
        "X-Ray Unblock": 55,
        "Self-Block": 35,
        "King Shield Lift": 30,
        "Removed Defender": 0,
    }
    counts: dict[str, int] = {k: 0 for k in quotas}
    collected: list[dict] = []

    games_seen = 0
    games_parsed = 0
    t0 = time.time()

    for game_text in iter_pgn_games(args.url, max_mb=400):
        if len(collected) >= args.target or (time.time() - t0) >= args.max_seconds:
            break
        games_seen += 1

        if args.require_eval and "[%eval " not in game_text:
            continue
        v_match = HEADER_VARIANT.search(game_text)
        if v_match and v_match.group(1) != "Standard":
            continue

        w_match = HEADER_WHITE_ELO.search(game_text)
        b_match = HEADER_BLACK_ELO.search(game_text)
        if not w_match or not b_match:
            continue
        avg_elo = round((int(w_match.group(1)) + int(b_match.group(1))) / 2)
        if avg_elo < args.min_elo:
            continue

        s_match = HEADER_SITE.search(game_text)
        g_match = HEADER_GAME_URL.search(game_text)
        link = s_match.group(1) if s_match else ""
        if not link.startswith("https://lichess.org/"):
            link = g_match.group(1) if g_match else ""
        if not link.startswith("https://lichess.org/"):
            continue

        game = chess.pgn.read_game(io.StringIO(game_text))
        if game is None:
            continue
        games_parsed += 1

        board = game.board()
        node = game
        ply = 0
        found_in_game = False

        while node.variations:
            next_node = node.variation(0)
            ply += 1
            if 16 <= ply <= 110 and not found_in_game:
                if not board.is_check() and len(board.piece_map()) >= 8:
                    legal_cnt = board.legal_moves.count()
                    if legal_cnt >= 22:
                        eval_val = parse_eval_value(
                            node.comment, board.turn == chess.BLACK
                        )
                        if (not args.require_eval) or (
                            eval_val is not None and -3.5 <= eval_val <= 8.5
                        ):
                            fen_raw = board.fen()
                            if fen_raw not in seen_fens:
                                losing = find_quick_losing_moves(board, max_losing=2)
                                if losing is not None:
                                    raw_candidate = {
                                        "id": None,
                                        "fen": fen_raw,
                                        "eval": eval_val if eval_val is not None else 0.0,
                                        "averageLichessElo": avg_elo,
                                        "link": link,
                                    }
                                    analyzed = analyze_puzzle(raw_candidate)
                                    if analyzed is not None:
                                        mech = analyzed["mechanism"]
                                        score = analyzed["difficultyScore"]
                                        lmc = analyzed["losingMovesCount"]
                                        quota = quotas.get(mech, 0)
                                        allow_two = (
                                            lmc == 1
                                            or (score >= 86 and mech in ("Blocked Defender", "Unpinned Mater", "Backfire Check", "En Passant Blunder", "Castling Blunder"))
                                        )
                                        if (
                                            quota > 0
                                            and counts.get(mech, 0) < quota
                                            and score >= args.min_score
                                            and allow_two
                                        ):
                                            counts[mech] = counts.get(mech, 0) + 1
                                            collected.append(raw_candidate)
                                            seen_fens.add(fen_raw)
                                            seen_fens.add(board.mirror().fen())
                                            found_in_game = True
                                            if len(collected) >= args.target:
                                                break
            board.push(next_node.move)
            node = next_node

    elapsed = time.time() - t0
    print(
        json.dumps(
            {
                "elapsed_sec": round(elapsed, 2),
                "games_seen": games_seen,
                "games_parsed": games_parsed,
                "collected": len(collected),
                "by_mechanism": {k: v for k, v in counts.items() if v > 0},
            },
            indent=2,
        )
    )

    if args.append and collected:
        raw_path = root / "raw_data" / "puzzles.json"
        with raw_path.open("r", encoding="utf-8") as f:
            dump = json.load(f)
        if isinstance(dump, list):
            dump.append(collected)
        else:
            dump = [dump, collected]
        with raw_path.open("w", encoding="utf-8") as f:
            json.dump(dump, f, indent=4)
        print(f"Appended {len(collected)} new puzzles to {raw_path}")


if __name__ == "__main__":
    main()
