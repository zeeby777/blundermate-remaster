export type DifficultyTier = "Easy" | "Medium" | "Hard" | "Diabolical";

export type SpeedTier = "INSTANT" | "SHARP" | "CLEAN" | "STEADY" | "FOUND";

export type GameMode = "daily" | "time-attack";

export interface Puzzle {
  id: string;
  fen: string;
  flipped: boolean;
  eval: number | string;
  averageLichessElo: number;
  link: string;
  difficultyScore: number;
  difficultyRating: number;
  difficultyTier: DifficultyTier;
  mechanism: string;
  legalMovesCount: number;
  losingMovesCount: number;
  losingPiecesCount: number;
  inCheck: boolean;
  pieceCount: number;
  bestHintMove: string;
  bestHintMate: string;
  losingMoves: string[];
}

export interface DailyRoundConfig {
  roundIndex: number; // 0..4
  maxPoints: number; // sum across 5 rounds === 1000
  puzzle: Puzzle;
}

export interface DailyRoundResult {
  puzzleId: string;
  solved: boolean;
  timeUsedSec: number;
  points: number;
  maxPoints: number;
  tier: SpeedTier;
  wrongAttempts: number;
  playedMoveUci?: string;
  playedMoveSan?: string;
  mateMoveUci?: string;
  mateMoveSan?: string;
}

export interface DailyDayProgress {
  dateKey: string;
  dailyNumber: number;
  results: DailyRoundResult[];
  completed: boolean;
}

export interface TimeAttackRecord {
  bestSolved: number;
  bestScore: number;
  fastestSolveSec: number | null;
  hardestSolvedRating: number;
  totalRuns: number;
}
