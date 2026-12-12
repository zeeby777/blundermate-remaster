import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import puzzlesData from "../../server/data/puzzles.json";
import type { Puzzle } from "../types/puzzle";
import {
  evaluateBlunderMove,
  formatEval,
  formatUciAsSan,
  getLegalTargetsFromChess,
  getSideToPlay,
  replayUciSequence,
} from "./chessLogic";

const puzzles = puzzlesData as Puzzle[];

describe("chessLogic", () => {
  it("detects side to play from FEN", () => {
    expect(getSideToPlay("8/8/8/8/8/8/8/4K2k w - - 0 1")).toBe("white");
    expect(getSideToPlay("8/8/8/8/8/8/8/4K2k b - - 0 1")).toBe("black");
  });

  it("validates every puzzle is White-to-move and bestHintMove is a true Mate-in-1 blunder", () => {
    expect(puzzles.length).toBeGreaterThan(600);
    for (const p of puzzles) {
      expect(getSideToPlay(p.fen), `puzzle ${p.id} turn`).toBe("white");
      const from = p.bestHintMove.slice(0, 2) as Parameters<typeof evaluateBlunderMove>[1];
      const to = p.bestHintMove.slice(2, 4) as Parameters<typeof evaluateBlunderMove>[2];
      const promo = (p.bestHintMove[4] as "q" | "r" | "b" | "n" | undefined) ?? "q";
      const res = evaluateBlunderMove(p.fen, from, to, promo);
      expect(res.valid, `puzzle ${p.id} move ${p.bestHintMove}`).toBe(true);
      expect(res.isSolution, `puzzle ${p.id} solution ${p.bestHintMove}`).toBe(true);
      expect(res.mateMove).toBeDefined();
    }
  }, 15000);

  it("rejects non-blunder moves and illegal moves", () => {
    // 6FT970BO: 8/5Q2/8/1kp1p3/2q5/1K3P2/1P6/8 w - - 1 45
    // b3a3 allows mate, b3b2 does not
    const fen = "8/5Q2/8/1kp1p3/2q5/1K3P2/1P6/8 w - - 1 45";
    const illegal = evaluateBlunderMove(fen, "b3", "c4");
    expect(illegal.valid).toBe(false);
    expect(illegal.isSolution).toBe(false);

    const chess = new Chess(fen);
    const legalMoves = chess.moves({ verbose: true });
    const safeMove = legalMoves.find((m) => `${m.from}${m.to}` !== "b3a3");
    expect(safeMove).toBeDefined();
    if (safeMove) {
      const safeRes = evaluateBlunderMove(fen, safeMove.from, safeMove.to);
      expect(safeRes.valid).toBe(true);
      expect(safeRes.isSolution).toBe(false);
    }
  });

  it("replays UCI sequence cleanly to checkmate FEN", () => {
    const p = puzzles[0];
    const seq = replayUciSequence(p.fen, p.bestHintMove, p.bestHintMate);
    expect(seq).not.toBeNull();
    if (seq) {
      const board = new Chess(seq.afterMateFen);
      expect(board.isCheckmate()).toBe(true);
    }
  });

  it("formats eval values and legal targets", () => {
    expect(formatEval(2.5)).toBe("+2.50");
    expect(formatEval(0)).toBe("0.00");
    expect(formatEval(-1.25)).toBe("-1.25");
    expect(formatEval("M2")).toBe("M2");

    const chess = new Chess("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    const targets = getLegalTargetsFromChess(chess, "e2");
    expect(Object.keys(targets).sort()).toEqual(["e3", "e4"]);
    expect(formatUciAsSan(chess.fen(), "e2e4")).toBe("e4");
  });
});
