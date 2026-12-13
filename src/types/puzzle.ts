export type DifficultyTier = "Easy" | "Medium" | "Hard" | "Very Hard" | "Diabolical";

export type SpeedTier = "INSTANT" | "SHARP" | "CLEAN" | "STEADY" | "FOUND";

export type GameMode = "daily" | "time-attack";

export type TimeAttackPeriod = "daily" | "weekly" | "all-time";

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
  maxElo: number; // negative; sum across 5 rounds === -2800
  puzzle: Puzzle;
}

export interface DailyRoundResult {
  puzzleId: string;
  solved: boolean;
  timeUsedSec: number;
  elo: number;
  maxElo: number;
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

export interface TimeAttackPeriodBest {
  periodKey: string;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
}

export interface DailyLeaderboardEntry {
  rank: number;
  name: string;
  timeSec: number;
  elo: number;
  tier: SpeedTier;
  isYou: boolean;
}

export interface CurveBin {
  x: number;
  density: number;
}

export interface DailyLeaderboardData {
  isEstimated: boolean;
  rank: number | null;
  totalPlayers: number;
  betterThanPct: number | null;
  playerEntry: DailyLeaderboardEntry | null;
  entries: DailyLeaderboardEntry[];
  curve: CurveBin[];
  minX: number;
  maxX: number;
  playerX: number | null;
  axisLabels: Array<{ x: number; label: string }>;
}

export interface TimeAttackLeaderboardEntry {
  rank: number;
  name: string;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
  isYou: boolean;
}

export interface TimeAttackLeaderboardData {
  period: TimeAttackPeriod;
  periodLabel: string;
  rank: number | null;
  totalPlayers: number;
  betterThanPct: number | null;
  playerEntry: TimeAttackLeaderboardEntry | null;
  entries: TimeAttackLeaderboardEntry[];
}
