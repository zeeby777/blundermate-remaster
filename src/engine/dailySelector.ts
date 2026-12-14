import type {
  DailyRoundConfig,
  DifficultyTier,
  Puzzle,
  SpeedTier,
} from "../types/puzzle";

export const DAILY_TOTAL_ELO = -3000;
export const DAILY_MIN_ELO_PER_GAME = -100;
export const DAILY_WRONG_PENALTY_ELO = 100;
export const DAILY_TAPER_END_SEC = 43.5;
export const DAILY_GRACE_SEC = 1.5;

export interface SpeedTierInfo {
  tier: SpeedTier;
  color: string;
  bar: string;
  bg: string;
  border: string;
  tile: string;
}

export interface EloTitleInfo {
  title: string;
  minAbsElo: number;
  color: string;
  bg: string;
  border: string;
}

export const ELO_TITLES: ReadonlyArray<EloTitleInfo> = [
  {
    title: "Anti-Magnus",
    minAbsElo: 2800,
    color: "text-[#E8C547]",
    bg: "bg-[#E8C547]/15",
    border: "border-[#E8C547]/50",
  },
  {
    title: "Super Anti-GM",
    minAbsElo: 2700,
    color: "text-[#E8C547]",
    bg: "bg-[#E8C547]/12",
    border: "border-[#E8C547]/45",
  },
  {
    title: "Anti-GM",
    minAbsElo: 2500,
    color: "text-[#E08253]",
    bg: "bg-[#E08253]/12",
    border: "border-[#E08253]/45",
  },
  {
    title: "Anti-IM",
    minAbsElo: 2300,
    color: "text-[#82B88C]",
    bg: "bg-[#82B88C]/12",
    border: "border-[#82B88C]/45",
  },
  {
    title: "Anti-FM",
    minAbsElo: 2100,
    color: "text-[#7DB4D8]",
    bg: "bg-[#7DB4D8]/12",
    border: "border-[#7DB4D8]/45",
  },
  {
    title: "Anti-NM",
    minAbsElo: 1900,
    color: "text-[#A895D6]",
    bg: "bg-[#A895D6]/12",
    border: "border-[#A895D6]/45",
  },
  {
    title: "Matchfixer",
    minAbsElo: 1500,
    color: "text-[#A895D6]",
    bg: "bg-[#A895D6]/10",
    border: "border-[#A895D6]/35",
  },
  {
    title: "Sandbagger",
    minAbsElo: 900,
    color: "text-[#C8C2B6]",
    bg: "bg-[#C8C2B6]/10",
    border: "border-[#C8C2B6]/30",
  },
  {
    title: "Good Player",
    minAbsElo: 0,
    color: "text-[#9C968B]",
    bg: "bg-[#9C968B]/10",
    border: "border-[#9C968B]/30",
  },
];

export function getDailyEloTitle(totalElo: number): EloTitleInfo {
  const abs = Math.abs(totalElo);
  return (
    ELO_TITLES.find((entry) => abs >= entry.minAbsElo) ??
    ELO_TITLES[ELO_TITLES.length - 1]
  );
}

export function formatElo(elo: number): string {
  const rounded = Math.round(elo);
  return rounded > 0 ? `+${rounded.toLocaleString()}` : rounded.toLocaleString();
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
    color: "text-[#A895D6]",
    bar: "bg-[#A895D6]",
    bg: "bg-[#A895D6]/12",
    border: "border-[#A895D6]/45",
    tile: "🟪",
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
    color: "text-[#82B88C]",
    bar: "bg-[#82B88C]",
    bg: "bg-[#82B88C]/12",
    border: "border-[#82B88C]/45",
    tile: "🟩",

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

export function calculateDailyRoundElo(
  timeUsedSec: number,
  maxElo: number
): { elo: number; tier: SpeedTier } {
  const tier = getSpeedTier(timeUsedSec);
  const maxMag = Math.abs(maxElo);
  const minMag = Math.abs(DAILY_MIN_ELO_PER_GAME);

  if (timeUsedSec <= DAILY_GRACE_SEC) {
    return { elo: -maxMag, tier };
  }
  if (timeUsedSec >= DAILY_TAPER_END_SEC) {
    return { elo: -minMag, tier };
  }
  const progress =
    (timeUsedSec - DAILY_GRACE_SEC) / (DAILY_TAPER_END_SEC - DAILY_GRACE_SEC);
  const mag = Math.round(minMag + (maxMag - minMag) * (1 - progress));
  return {
    elo: -Math.max(minMag, Math.min(maxMag, mag)),
    tier,
  };
}

const EPOCH_UTC_MS = Date.UTC(2026, 11, 12);

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailyNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetUtcMs = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((targetUtcMs - EPOCH_UTC_MS) / 86_400_000);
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
  [5, 34],    // Round 1: Easy
  [35, 61],   // Round 2: Medium
  [62, 81],   // Round 3: Hard
  [82, 103],  // Round 4: Very Hard
  [104, 125], // Round 5: Diabolical
];

export function allocateDailyMaxElo(chosen: Puzzle[]): number[] {
  const totalMag = Math.abs(DAILY_TOTAL_ELO);
  const minMag = Math.abs(DAILY_MIN_ELO_PER_GAME);
  const bonusPool = totalMag - chosen.length * minMag;
  const weights = chosen.map((p) => 15 + p.difficultyScore);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const rawAlloc = weights.map(
    (w) => minMag + Math.floor((bonusPool * w) / weightSum)
  );
  let remainder = totalMag - rawAlloc.reduce((a, b) => a + b, 0);
  for (
    let i = rawAlloc.length - 1;
    remainder > 0;
    i = (i - 1 + rawAlloc.length) % rawAlloc.length
  ) {
    rawAlloc[i] += 1;
    remainder -= 1;
  }
  return rawAlloc.map((v) => -v);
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
  const maxEloList = allocateDailyMaxElo(selected);

  return selected.map((puzzle, idx) => ({
    roundIndex: idx,
    maxElo: maxEloList[idx],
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
    case "Very Hard":
      return 10;
    case "Diabolical":
      return 12;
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
    maxScore = 103;
  } else {
    minScore = 72;
    maxScore = 125;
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
