"""Stream Lichess's 6.2M puzzle CSV dump to harvest extreme Diabolical (score >= 104) puzzles."""

from __future__ import annotations

import argparse
import csv
import io
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

import chess
import zstandard

from build_puzzles import analyze_puzzle, load_raw_puzzles
from mine_lichess_puzzles import find_quick_losing_moves

CSV_URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst"


def fetch_cloud_eval(fen: str, is_black: bool) -> float | str:
    try:
        url = "https://lichess.org/api/cloud-eval?" + urllib.parse.urlencode({"fen": fen, "multiPv": 1})
        req = urllib.request.Request(url, headers={"User-Agent": "blundermate-miner/2.0"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        pvs = data.get("pvs") or []
        if not pvs:
            return "—"
        pv = pvs[0]
        if "mate" in pv:
            mate = int(pv["mate"])
            if is_black:
                mate = -mate
            return f"M{mate}" if mate > 0 else f"-M{abs(mate)}"
        if "cp" in pv:
            cp = float(pv["cp"]) / 100.0
            return round(-cp if is_black else cp, 2)
    except Exception:
        pass
    return "—"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=CSV_URL)
    parser.add_argument("--target", type=int, default=40)
    parser.add_argument("--max-seconds", type=int, default=65)
    parser.add_argument("--min-rating", type=int, default=1650)
    parser.add_argument("--min-score", type=int, default=104)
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
        "En Passant Blunder": 20,
        "Castling Blunder": 20,
        "Blocked Defender": 15,
        "Unpinned Mater": 15,
        "Backfire Check": 15,
        "X-Ray Unblock": 15,
        "Self-Block": 12,
        "King Shield Lift": 10,
        "Removed Defender": 0,
    }
    counts: dict[str, int] = {k: 0 for k in quotas}
    collected: list[dict] = []
    orig_fen_meta: list[tuple[str, bool]] = []

    req = urllib.request.Request(args.url, headers={"User-Agent": "blundermate-miner/2.0"})
    resp = urllib.request.urlopen(req, timeout=30)
    dctx = zstandard.ZstdDecompressor()
    reader = io.TextIOWrapper(
        dctx.stream_reader(resp, read_size=131072),
        encoding="utf-8",
        errors="replace",
    )
    csv_reader = csv.reader(reader)
    next(csv_reader, None)  # skip header

    rows_seen = 0
    boards_checked = 0
    t0 = time.time()

    for row in csv_reader:
        if len(collected) >= args.target or (time.time() - t0) >= args.max_seconds:
            break
        if len(row) < 9:
            continue
        rows_seen += 1
        try:
            rating = int(row[3])
        except ValueError:
            continue
        if rating < args.min_rating:
            continue

        fen = row[1]
        moves = row[2].split()
        game_url = row[8]
        if not game_url.startswith("https://lichess.org/"):
            continue

        # Build both pre-blunder FEN and puzzle-start FEN (after Moves[0])
        try:
            board = chess.Board(fen)
        except ValueError:
            continue

        candidates_to_test: list[chess.Board] = [board.copy()]
        if moves:
            try:
                board.push_uci(moves[0])
                candidates_to_test.append(board)
            except ValueError:
                pass

        for cand_board in candidates_to_test:
            if cand_board.is_check() or len(cand_board.piece_map()) < 14:
                continue
            if cand_board.legal_moves.count() < 28:
                continue
            boards_checked += 1
            cand_fen = cand_board.fen()
            if cand_fen in seen_fens:
                continue

            losing = find_quick_losing_moves(cand_board, max_losing=1)
            if losing is None:
                continue

            # Keep rating in realistic Lichess game range while preserving puzzle toughness
            elo_est = max(1750, min(2550, rating))
            raw_candidate = {
                "id": None,
                "fen": cand_fen,
                "eval": "—",
                "averageLichessElo": elo_est,
                "link": game_url,
            }
            analyzed = analyze_puzzle(raw_candidate)
            if analyzed is None:
                continue

            mech = analyzed["mechanism"]
            score = analyzed["difficultyScore"]
            quota = quotas.get(mech, 0)
            if (
                quota > 0
                and counts.get(mech, 0) < quota
                and score >= args.min_score
                and analyzed["losingMovesCount"] == 1
            ):
                counts[mech] = counts.get(mech, 0) + 1
                collected.append(raw_candidate)
                orig_fen_meta.append((cand_fen, cand_board.turn == chess.BLACK))
                seen_fens.add(cand_fen)
                seen_fens.add(cand_board.mirror().fen())
                break  # at most 1 per Lichess puzzle row

    # Enrich collected Diabolical puzzles with Lichess cloud eval when available
    evals_found = 0
    for item, (orig_fen, is_black) in zip(collected, orig_fen_meta):
        ev = fetch_cloud_eval(orig_fen, is_black)
        if ev != "—":
            item["eval"] = ev
            evals_found += 1

    elapsed = time.time() - t0
    print(
        json.dumps(
            {
                "elapsed_sec": round(elapsed, 2),
                "rows_seen": rows_seen,
                "boards_checked": boards_checked,
                "collected": len(collected),
                "cloud_evals_found": evals_found,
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
