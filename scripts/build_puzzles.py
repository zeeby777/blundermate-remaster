"""Build cleaned and difficulty-rated Blundermate puzzle database."""

import json
import math
from pathlib import Path
import chess


def load_raw_puzzles(raw_dir: Path) -> list[dict]:
    """Load and deduplicate raw puzzles from JSON dump."""
    with (raw_dir / "puzzles.json").open("r", encoding="utf-8") as f:
        dump = json.load(f)

    def flatten(dump):
        items = []
        for entry in dump:
            if isinstance(entry, list):
                items.extend(entry)
            elif isinstance(entry, dict):
                items.append(entry)
        return items

    by_fen: dict[str, dict] = {}

    for p in flatten(dump):
        fen = p["fen"]
        existing = by_fen.get(fen)
        merged = dict(p)
        if not merged.get("id") and existing and existing.get("id"):
            merged["id"] = existing["id"]
        by_fen[fen] = merged

    seen_ids: set[str] = set()
    result = []
    for idx, p in enumerate(by_fen.values()):
        pid = p.get("id") or f"BM{idx:05d}"
        if pid in seen_ids:
            pid = f"{pid}_{idx}"
        seen_ids.add(pid)
        p["id"] = pid
        result.append(p)
    return result


def classify_and_score_move(
    board: chess.Board,
    board_opp_turn: chess.Board,
    move: chess.Move,
    mates: list[chess.Move],
) -> tuple[int, str, chess.Move]:
    """Score how obscure/hard a single losing move is to spot for a human."""
    us = board.turn
    our_king = board.king(us)
    in_check = board.is_check()
    is_capture = board.is_capture(move)

    board_after = board.copy()
    board_after.push(move)
    piece_after = board_after.piece_at(move.to_square)
    piece_type = piece_after.piece_type if piece_after else chess.PAWN
    gives_check = board_after.is_check()

    best_obsc = 999
    best_mech = "Removed Defender"
    best_opp = mates[0]

    for opp in mates:
        opp_piece = board_after.piece_at(opp.from_square)
        opp_pt = opp_piece.piece_type if opp_piece else chess.QUEEN

        board_mate = board_after.copy()
        board_mate.push(opp)
        checkers = board_mate.checkers()
        discovered = (opp.to_square not in checkers) or (len(checkers) > 1)
        dist = chess.square_distance(opp.from_square, opp.to_square)

        if board.is_en_passant(move):
            mech = "En Passant Blunder"
            base = 64
        elif board.is_castling(move):
            mech = "Castling Blunder"
            base = 56
        elif piece_type == chess.KING:
            mech = "King Walk"
            base = 12
        else:
            opp_was_legal = (not in_check) and (opp in board_opp_turn.legal_moves)
            if our_king is not None and chess.square_distance(move.to_square, our_king) == 1 and not opp_was_legal:
                mech = "Self-Block"
                base = 42
            elif opp_was_legal:
                if opp.to_square in board.attacks(move.from_square):
                    mech = "Removed Defender"
                    base = 28
                elif our_king is not None and chess.square_distance(move.to_square, our_king) == 1:
                    mech = "Self-Block"
                    base = 38
                else:
                    our_def_before = board.attackers(us, opp.to_square)
                    our_def_after = board_after.attackers(us, opp.to_square)
                    if len(our_def_before) > len(our_def_after) and move.from_square not in our_def_before:
                        mech = "Blocked Defender"
                        base = 56
                    else:
                        mech = "King Shield Lift"
                        base = 46
            else:
                if board.is_pinned(not us, opp.from_square):
                    mech = "Unpinned Mater"
                    base = 60
                else:
                    mech = "X-Ray Unblock"
                    base = 52

        mate_mod = 0
        if opp_pt == chess.QUEEN:
            mate_mod = 0 if dist <= 2 else 6
        elif opp_pt == chess.ROOK:
            mate_mod = 4 if dist <= 3 else 8
        elif opp_pt == chess.BISHOP:
            mate_mod = 12
        elif opp_pt == chess.KNIGHT:
            mate_mod = 16
        elif opp_pt == chess.PAWN:
            mate_mod = 14
        if discovered:
            mate_mod += 16

        disguise = 0
        if gives_check:
            disguise += 14
            if piece_type != chess.KING and mech not in (
                "En Passant Blunder",
                "Castling Blunder",
                "Unpinned Mater",
                "Blocked Defender",
            ):
                mech = "Backfire Check"
        if is_capture:
            disguise += 4
        if piece_type == chess.PAWN and our_king is not None and chess.square_distance(move.to_square, our_king) > 2:
            disguise += 4

        obsc = base + mate_mod + disguise
        if obsc < best_obsc:
            best_obsc = obsc
            best_mech = mech
            best_opp = opp

    return best_obsc, best_mech, best_opp


def analyze_puzzle(raw: dict) -> dict | None:
    """Validate puzzle and compute multi-factor Blundermate difficulty score."""
    fen = raw["fen"]
    board = chess.Board(fen)
    flipped = board.turn == chess.BLACK
    if flipped:
        board = board.mirror()
        fen = board.fen()
    legal = list(board.legal_moves)
    if not legal:
        return None

    us = board.turn
    in_check = board.is_check()
    board_opp_turn = board.copy()
    board_opp_turn.turn = not us
    board_opp_turn.ep_square = None

    elo_val = raw.get("averageLichessElo", 1700)
    elo = int(elo_val) if isinstance(elo_val, (int, float)) else 1700

    solutions = []
    losing_pieces: set[int] = set()

    for move in legal:
        board.push(move)
        mates = []
        for opp in board.legal_moves:
            board.push(opp)
            if board.is_checkmate():
                mates.append(opp)
            board.pop()
        board.pop()

        if not mates:
            continue

        losing_pieces.add(move.from_square)
        obsc, mech, best_opp = classify_and_score_move(board, board_opp_turn, move, mates)
        solutions.append({
            "move": move.uci(),
            "mate": best_opp.uci(),
            "mech": mech,
            "obsc": obsc,
        })

    # Must have at least 1 losing move and at least 1 non-losing move
    if not solutions or len(solutions) == len(legal):
        return None

    solutions.sort(key=lambda s: s["obsc"])
    easiest = solutions[0]

    eff_losing = 0.65 * len(solutions) + 0.35 * len(losing_pieces)
    sparsity = math.log(max(1.0, len(legal) / eff_losing))
    piece_count = len(board.piece_map())

    raw_score = (
        0.50 * easiest["obsc"]
        + 11.5 * sparsity
        + 0.45 * max(0, piece_count - 4)
        - (15 if in_check else 0)
        + (elo - 1650) * 0.008
    )

    score = max(5, min(125, round((raw_score + 8) * 1.08)))
    rating = round(750 + score * 14.5)

    if score < 35:
        tier = "Easy"
    elif score < 62:
        tier = "Medium"
    elif score < 82:
        tier = "Hard"
    elif score < 104:
        tier = "Very Hard"
    else:
        tier = "Diabolical"

    return {
        "id": raw["id"],
        "fen": fen,
        "flipped": flipped,
        "eval": raw.get("eval", 0.0),
        "averageLichessElo": elo,
        "link": raw.get("link", ""),
        "difficultyScore": score,
        "difficultyRating": rating,
        "difficultyTier": tier,
        "mechanism": easiest["mech"],
        "legalMovesCount": len(legal),
        "losingMovesCount": len(solutions),
        "losingPiecesCount": len(losing_pieces),
        "inCheck": in_check,
        "pieceCount": piece_count,
        "bestHintMove": easiest["move"],
        "bestHintMate": easiest["mate"],
        "losingMoves": [s["move"] for s in solutions],
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    raw_puzzles = load_raw_puzzles(root / "raw_data")
    cleaned = []
    for raw in raw_puzzles:
        item = analyze_puzzle(raw)
        if item is not None:
            cleaned.append(item)

    # Sort deterministically by difficultyScore then id
    cleaned.sort(key=lambda x: (x["difficultyScore"], x["id"]))

    out_path = root / "server" / "data" / "puzzles.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        json.dump(cleaned, f, separators=(",", ":"))

    print(f"Built {len(cleaned)} verified puzzles -> {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
