import { Chess, Square } from "chess.js";
import type { Puzzle } from "../types/puzzle";

export interface MoveEvaluation {
  valid: boolean;
  isSolution: boolean;
  moveSan?: string;
  moveUci?: string;
  afterPlayerFen?: string;
  afterMateFen?: string;
  mateMove?: {
    from: Square;
    to: Square;
    uci: string;
    san: string;
  };
}

export function getSideToPlay(fen: string): "white" | "black" {
  return fen.split(" ")[1] === "b" ? "black" : "white";
}

export function getLegalTargetsFromChess(
  chess: Chess,
  square: Square
): Record<string, { isCapture: boolean }> {
  const moves = chess.moves({ square, verbose: true });
  const targets: Record<string, { isCapture: boolean }> = {};
  for (const m of moves) {
    const existing = targets[m.to];
    const isCap = Boolean(m.captured);
    targets[m.to] = { isCapture: existing ? existing.isCapture || isCap : isCap };
  }
  return targets;
}

export function isPromotionFromChess(
  chess: Chess,
  from: Square,
  to: Square
): boolean {
  const piece = chess.get(from);
  if (!piece || piece.type !== "p") return false;
  const targetRank = to[1];
  return (piece.color === "w" && targetRank === "8") || (piece.color === "b" && targetRank === "1");
}

export function evaluateBlunderMove(
  fen: string,
  from: Square,
  to: Square,
  promotion: "q" | "r" | "b" | "n" = "q"
): MoveEvaluation {
  const chess = new Chess(fen);
  let playerMove;
  try {
    playerMove = chess.move({ from, to, promotion });
  } catch {
    return { valid: false, isSolution: false };
  }

  if (!playerMove) {
    return { valid: false, isSolution: false };
  }

  const moveUci = `${playerMove.from}${playerMove.to}${playerMove.promotion ?? ""}`;
  const afterPlayerFen = chess.fen();

  const oppMoves = chess.moves({ verbose: true });
  for (const opp of oppMoves) {
    const executed = chess.move({
      from: opp.from,
      to: opp.to,
      promotion: opp.promotion,
    });
    if (executed) {
      const isMate = chess.isCheckmate();
      const afterMateFen = isMate ? chess.fen() : "";
      chess.undo();
      if (isMate) {
        return {
          valid: true,
          isSolution: true,
          moveSan: playerMove.san,
          moveUci,
          afterPlayerFen,
          afterMateFen,
          mateMove: {
            from: executed.from,
            to: executed.to,
            uci: `${executed.from}${executed.to}${executed.promotion ?? ""}`,
            san: executed.san,
          },
        };
      }
    }
  }

  return {
    valid: true,
    isSolution: false,
    moveSan: playerMove.san,
    moveUci,
  };
}

export function replayUciSequence(
  fen: string,
  playerUci: string,
  mateUci: string
): {
  afterPlayerFen: string;
  afterMateFen: string;
  playerSan: string;
  mateSan: string;
  playerFrom: Square;
  playerTo: Square;
  mateFrom: Square;
  mateTo: Square;
} | null {
  try {
    const chess = new Chess(fen);
    const pFrom = playerUci.slice(0, 2) as Square;
    const pTo = playerUci.slice(2, 4) as Square;
    const pPromo = playerUci[4] as "q" | "r" | "b" | "n" | undefined;
    const pMove = chess.move({ from: pFrom, to: pTo, promotion: pPromo });
    if (!pMove) return null;
    const afterPlayerFen = chess.fen();

    const mFrom = mateUci.slice(0, 2) as Square;
    const mTo = mateUci.slice(2, 4) as Square;
    const mPromo = mateUci[4] as "q" | "r" | "b" | "n" | undefined;
    const mMove = chess.move({ from: mFrom, to: mTo, promotion: mPromo });
    if (!mMove) return null;

    return {
      afterPlayerFen,
      afterMateFen: chess.fen(),
      playerSan: pMove.san,
      mateSan: mMove.san,
      playerFrom: pFrom,
      playerTo: pTo,
      mateFrom: mFrom,
      mateTo: mTo,
    };
  } catch {
    return null;
  }
}

export function formatEval(evalVal: number | string): string {
  if (typeof evalVal === "string") return evalVal;
  if (evalVal > 0) return `+${evalVal.toFixed(2)}`;
  if (evalVal === 0) return "0.00";
  return evalVal.toFixed(2);
}

export function formatUciAsSan(fen: string, uci: string): string {
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: (uci[4] as "q" | "r" | "b" | "n" | undefined) ?? undefined,
    });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

export interface DifficultySummary {
  ratioPct: number;
  losingMovesCount: number;
  legalMovesCount: number;
  mechanism: string;
  pieceCount: number;
  inCheck: boolean;
}

export function getDifficultySummary(puzzle: Puzzle): DifficultySummary {
  return {
    ratioPct: Math.max(
      1,
      Math.round((puzzle.losingMovesCount / puzzle.legalMovesCount) * 100)
    ),
    losingMovesCount: puzzle.losingMovesCount,
    legalMovesCount: puzzle.legalMovesCount,
    mechanism: puzzle.mechanism,
    pieceCount: puzzle.pieceCount,
    inCheck: puzzle.inCheck,
  };
}
