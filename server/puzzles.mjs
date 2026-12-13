import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PUZZLES_PATH = resolve("server/data/puzzles.json");
const ALL_PUZZLES = JSON.parse(readFileSync(PUZZLES_PATH, "utf8"));

const DAILY_TOTAL_ELO = -2800;
const DAILY_MIN_ELO_PER_GAME = -100;
const EPOCH_UTC_MS = Date.UTC(2026, 11, 12);

const DAILY_SCORE_BANDS = [
  [5, 34],
  [35, 61],
  [62, 81],
  [82, 103],
  [104, 125],
];

function hashString(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function allocateDailyMaxElo(chosen) {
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

export function getDailyNumberFromKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetUtcMs = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((targetUtcMs - EPOCH_UTC_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function getDailyRoundsPayload(dateKey) {
  const rand = mulberry32(hashString(`blundermate-daily-${dateKey}`));
  const usedIds = new Set();

  const selected = DAILY_SCORE_BANDS.map(([minScore, maxScore]) => {
    let pool = ALL_PUZZLES.filter(
      (p) =>
        !usedIds.has(p.id) &&
        p.difficultyScore >= minScore &&
        p.difficultyScore <= maxScore
    );
    if (pool.length === 0) {
      pool = ALL_PUZZLES.filter((p) => !usedIds.has(p.id));
    }
    const chosen = pool[Math.floor(rand() * pool.length)];
    usedIds.add(chosen.id);
    return chosen;
  });

  selected.sort((a, b) => a.difficultyScore - b.difficultyScore);
  const maxEloList = allocateDailyMaxElo(selected);

  return {
    dateKey,
    dailyNumber: getDailyNumberFromKey(dateKey),
    rounds: selected.map((puzzle, idx) => ({
      roundIndex: idx,
      maxElo: maxEloList[idx],
      puzzle,
    })),
  };
}

function getTaDifficultyRange(solvedCount) {
  if (solvedCount < 2) return [5, 45];
  if (solvedCount < 5) return [28, 66];
  if (solvedCount < 10) return [45, 84];
  if (solvedCount < 16) return [58, 103];
  return [72, 125];
}

export function pickTimeAttackBatch(
  solvedCount = 0,
  excludeIds = [],
  limit = 8
) {
  const count = Math.max(1, Math.min(16, Number(limit) || 8));
  const seen = new Set(Array.isArray(excludeIds) ? excludeIds.map(String) : []);
  const batch = [];

  for (let i = 0; i < count; i++) {
    const [minScore, maxScore] = getTaDifficultyRange(
      Math.max(0, Number(solvedCount) || 0) + i
    );
    let pool = ALL_PUZZLES.filter(
      (p) =>
        !seen.has(p.id) &&
        p.difficultyScore >= minScore &&
        p.difficultyScore <= maxScore
    );
    if (pool.length === 0) {
      pool = ALL_PUZZLES.filter((p) => !seen.has(p.id));
    }
    if (pool.length === 0) {
      seen.clear();
      pool = ALL_PUZZLES;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    seen.add(chosen.id);
    batch.push(chosen);
  }

  return batch;
}
