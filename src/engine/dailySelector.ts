import type {
  DailyRoundConfig,
  DifficultyTier,
  Puzzle,
  SpeedTier,
} from "../types/puzzle";

export const DAILY_TOTAL_POINTS = 1000;
export const DAILY_MIN_POINTS_PER_GAME = 50;
export const DAILY_TAPER_END_SEC = 45;
export const DAILY_GRACE_SEC = 1.5;

export interface SpeedTierInfo {
  tier: SpeedTier;
  color: string;
  bar: string;
  bg: string;
  border: string;
  tile: string;
}

export const SPEED_TIER_META: Record<SpeedTier, SpeedTierInfo> = {
  INSTANT: {
    tier: "INSTANT",
    color: "text-[#E8C547]",
    bar: "bg-[#E8C547]",
    bg: "bg-[#E8C547]/12",
    border: "border-[#E8C547]/45",
    tile: "🟨",
  },
  SHARP: {
    tier: "SHARP",
    color: "text-[#82B88C]",
    bar: "bg-[#82B88C]",
    bg: "bg-[#82B88C]/12",
    border: "border-[#82B88C]/45",
    tile: "🟩",
  },
  CLEAN: {
    tier: "CLEAN",
    color: "text-[#7DB4D8]",
    bar: "bg-[#7DB4D8]",
    bg: "bg-[#7DB4D8]/12",
    border: "border-[#7DB4D8]/45",
    tile: "🟦",
  },
  STEADY: {
    tier: "STEADY",
    color: "text-[#A895D6]",
    bar: "bg-[#A895D6]",
    bg: "bg-[#A895D6]/12",
    border: "border-[#A895D6]/45",
    tile: "🟪",
  },
  FOUND: {
    tier: "FOUND",
    color: "text-[#9C968B]",
    bar: "bg-[#9C968B]",
    bg: "bg-[#9C968B]/12",
    border: "border-[#9C968B]/40",
    tile: "⬜",
  },
};

export function getSpeedTier(timeUsedSec: number): SpeedTier {
  if (timeUsedSec <= 3.5) return "INSTANT";
  if (timeUsedSec <= 8.0) return "SHARP";
  if (timeUsedSec <= 16.0) return "CLEAN";
  if (timeUsedSec <= 30.0) return "STEADY";
  return "FOUND";
}

export function calculateDailyRoundScore(
  timeUsedSec: number,
  maxPoints: number
): { points: number; tier: SpeedTier } {
  const tier = getSpeedTier(timeUsedSec);
  if (timeUsedSec <= DAILY_GRACE_SEC) {
    return { points: maxPoints, tier };
  }
  if (timeUsedSec >= DAILY_TAPER_END_SEC) {
    return { points: DAILY_MIN_POINTS_PER_GAME, tier };
  }
  const progress =
    (timeUsedSec - DAILY_GRACE_SEC) / (DAILY_TAPER_END_SEC - DAILY_GRACE_SEC);
  const points = Math.round(
    DAILY_MIN_POINTS_PER_GAME +
      (maxPoints - DAILY_MIN_POINTS_PER_GAME) * (1 - progress)
  );
  return {
    points: Math.max(DAILY_MIN_POINTS_PER_GAME, Math.min(maxPoints, points)),
    tier,
  };
}

const EPOCH_DATE = new Date("2026-12-07T00:00:00");

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailyNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const diffDays = Math.floor((target.getTime() - EPOCH_DATE.getTime()) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAILY_SCORE_BANDS: ReadonlyArray<readonly [number, number]> = [
  [5, 34],   // Round 1: Easy
  [30, 52],  // Round 2: Easy-Medium
  [48, 67],  // Round 3: Medium
  [64, 81],  // Round 4: Hard
  [78, 99],  // Round 5: Hard-Diabolical
];

export function allocateDailyMaxPoints(chosen: Puzzle[]): number[] {
  // Base 50 floor per game + remaining 750 distributed by difficulty weight
  const bonusPool = DAILY_TOTAL_POINTS - chosen.length * DAILY_MIN_POINTS_PER_GAME;
  const weights = chosen.map((p) => 15 + p.difficultyScore);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const rawAlloc = weights.map((w) =>
    DAILY_MIN_POINTS_PER_GAME + Math.floor((bonusPool * w) / weightSum)
  );
  let remainder = DAILY_TOTAL_POINTS - rawAlloc.reduce((a, b) => a + b, 0);
  // Assign remaining points starting from the hardest puzzle down
  for (let i = rawAlloc.length - 1; remainder > 0; i = (i - 1 + rawAlloc.length) % rawAlloc.length) {
    rawAlloc[i] += 1;
    remainder -= 1;
  }
  return rawAlloc;
}

export function buildDailyChallenge(
  puzzles: Puzzle[],
  dateKey: string
): DailyRoundConfig[] {
  const rand = mulberry32(hashString(`blundermate-daily-${dateKey}`));
  const usedIds = new Set<string>();

  const selected = DAILY_SCORE_BANDS.map(([minScore, maxScore]) => {
    let pool = puzzles.filter(
      (p) =>
        !usedIds.has(p.id) &&
        p.difficultyScore >= minScore &&
        p.difficultyScore <= maxScore
    );
    if (pool.length === 0) {
      pool = puzzles.filter((p) => !usedIds.has(p.id));
    }
    const chosen = pool[Math.floor(rand() * pool.length)];
    usedIds.add(chosen.id);
    return chosen;
  });

  // Ensure monotonic difficulty order across the 5 daily puzzles
  selected.sort((a, b) => a.difficultyScore - b.difficultyScore);
  const maxPointsList = allocateDailyMaxPoints(selected);

  return selected.map((puzzle, idx) => ({
    roundIndex: idx,
    maxPoints: maxPointsList[idx],
    puzzle,
  }));
}

export function getTimeAttackBonus(tier: DifficultyTier): number {
  switch (tier) {
    case "Easy":
      return 4;
    case "Medium":
      return 6;
    case "Hard":
      return 8;
    case "Diabolical":
      return 10;
  }
}

export function pickTimeAttackPuzzle(
  puzzles: Puzzle[],
  seenIds: Set<string>,
  solvedCount: number
): Puzzle {
  let minScore = 5;
  let maxScore = 55;
  if (solvedCount < 2) {
    minScore = 5;
    maxScore = 45;
  } else if (solvedCount < 5) {
    minScore = 28;
    maxScore = 66;
  } else if (solvedCount < 10) {
    minScore = 45;
    maxScore = 84;
  } else if (solvedCount < 16) {
    minScore = 58;
    maxScore = 95;
  } else {
    minScore = 68;
    maxScore = 99;
  }

  let pool = puzzles.filter(
    (p) =>
      !seenIds.has(p.id) &&
      p.difficultyScore >= minScore &&
      p.difficultyScore <= maxScore
  );

  if (pool.length === 0) {
    pool = puzzles.filter((p) => !seenIds.has(p.id));
  }
  if (pool.length === 0) {
    seenIds.clear();
    pool = puzzles;
  }

  return pool[Math.floor(Math.random() * pool.length)];
}
