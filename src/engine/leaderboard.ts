import type {
  CurveBin,
  DailyLeaderboardData,
  DailyLeaderboardEntry,
  DailyRoundResult,
  Puzzle,
  TimeAttackLeaderboardData,
  TimeAttackLeaderboardEntry,
  TimeAttackPeriod,
} from "../types/puzzle";
import { getSpeedTier } from "./dailySelector";
import {
  compareTimeAttackRuns,
  type StoredTimeAttackRun,
} from "./storage";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatShortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${SHORT_MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
}

export function formatWeekRangeLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const m1 = SHORT_MONTHS[monday.getUTCMonth()];
  const d1 = monday.getUTCDate();
  const m2 = SHORT_MONTHS[sunday.getUTCMonth()];
  const d2 = sunday.getUTCDate();

  if (monday.getUTCMonth() === sunday.getUTCMonth()) {
    return `${m1} ${d1}–${d2}`;
  }
  return `${m1} ${d1} – ${m2} ${d2}`;
}

export function selectLeaderboardWindow<
  T extends { rank: number; isYou: boolean },
>(entries: T[], topCount = 8): T[] {
  const indices = new Set<number>();
  const topLimit = Math.min(topCount, entries.length);
  for (let i = 0; i < topLimit; i++) {
    indices.add(i);
  }

  const playerIdx = entries.findIndex((e) => e.isYou);
  if (playerIdx >= topCount) {
    for (const neighbor of [playerIdx - 1, playerIdx, playerIdx + 1]) {
      if (neighbor >= 0 && neighbor < entries.length) {
        indices.add(neighbor);
      }
    }
  }

  return Array.from(indices)
    .sort((a, b) => a - b)
    .map((idx) => entries[idx]);
}

export const REAL_CURVE_MIN_PLAYERS = 5;

function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function smoothPasses(densities: number[], passes: number): number[] {
  let curr = [...densities];
  for (let p = 0; p < passes; p++) {
    const next = [...curr];
    for (let i = 1; i < curr.length - 1; i++) {
      next[i] = 0.25 * curr[i - 1] + 0.5 * curr[i] + 0.25 * curr[i + 1];
    }
    // Gentle boundary smoothing
    if (curr.length >= 2) {
      next[0] = 0.75 * curr[0] + 0.25 * curr[1];
      next[curr.length - 1] =
        0.75 * curr[curr.length - 1] + 0.25 * curr[curr.length - 2];
    }
    curr = next;
  }
  const peak = Math.max(1e-6, ...curr);
  return curr.map((v) => v / peak);
}

/**
 * Adaptive KDE curve for real player samples (>= 5 players).
 * Uses Silverman bandwidth with a minimum floor + extra smoothing passes on small samples
 * so 5–20 real data points never produce jagged/weird spikes.
 */
export function buildAdaptiveRealCurve(
  values: number[],
  minX: number,
  maxX: number,
  binCount = 36
): CurveBin[] {
  const span = maxX - minX;
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / Math.max(1, n - 1);
  const stdDev = Math.sqrt(variance);

  // Silverman rule of thumb with generous floor for small real sample sizes
  const silverman = (1.06 * stdDev) / Math.pow(n, 0.2);
  const minBandwidth = n < 15 ? span / 6.5 : span / 10;
  const bandwidth = Math.max(minBandwidth, Math.min(span / 3.5, silverman || minBandwidth));

  const rawDensities = new Array<number>(binCount).fill(0);
  for (let b = 0; b < binCount; b++) {
    const x = minX + (b / (binCount - 1)) * span;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const clamped = Math.max(minX, Math.min(maxX, values[i]));
      const d = (x - clamped) / bandwidth;
      sum += Math.exp(-0.5 * d * d);
    }
    rawDensities[b] = sum;
  }

  const passes = n < 12 ? 3 : n < 25 ? 2 : 1;
  const smoothed = smoothPasses(rawDensities, passes);

  return smoothed.map((density, b) => ({
    x: minX + (b / (binCount - 1)) * span,
    density,
  }));
}

function getPuzzleTimeDistributionParams(puzzle: Puzzle): {
  mu: number;
  sigma: number;
} {
  // Estimate realistic median solve time from difficultyScore, check state, and move sparsity
  const sparsityRatio =
    puzzle.losingMovesCount / Math.max(1, puzzle.legalMovesCount);
  let medianSec = 3.2 + (puzzle.difficultyScore / 100) * 16.5;
  if (puzzle.inCheck) medianSec *= 0.85;
  if (sparsityRatio > 0.25) medianSec *= 0.88;
  medianSec = Math.max(2.6, Math.min(24, medianSec));

  const sigma = 0.48 + (puzzle.difficultyScore / 100) * 0.16;
  return { mu: Math.log(medianSec), sigma };
}

function buildCalibratedLogNormalCurve(
  mu: number,
  sigma: number,
  minX: number,
  maxX: number,
  binCount = 36
): CurveBin[] {
  const span = maxX - minX;
  const raw = new Array<number>(binCount).fill(0);
  for (let b = 0; b < binCount; b++) {
    const x = Math.max(0.4, minX + (b / (binCount - 1)) * span);
    const z = (Math.log(x) - mu) / sigma;
    raw[b] = Math.exp(-0.5 * z * z) / (x * sigma);
  }
  const peak = Math.max(1e-6, ...raw);
  return raw.map((d, b) => ({
    x: minX + (b / (binCount - 1)) * span,
    density: d / peak,
  }));
}

function buildCalibratedNormalCurve(
  mean: number,
  sigma: number,
  minX: number,
  maxX: number,
  binCount = 36
): CurveBin[] {
  const span = maxX - minX;
  const raw = new Array<number>(binCount).fill(0);
  for (let b = 0; b < binCount; b++) {
    const x = minX + (b / (binCount - 1)) * span;
    const z = (x - mean) / sigma;
    raw[b] = Math.exp(-0.5 * z * z);
  }
  const peak = Math.max(1e-6, ...raw);
  return raw.map((d, b) => ({
    x: minX + (b / (binCount - 1)) * span,
    density: d / peak,
  }));
}

export function buildPuzzleLeaderboard(
  puzzle: Puzzle,
  playerResult: DailyRoundResult | undefined,
  playerName: string,
  realFieldResults: DailyRoundResult[] = []
): DailyLeaderboardData {
  const minX = 0;
  const maxX = 48;
  const axisLabels = [
    { x: 0, label: "0s" },
    { x: 8, label: "8s" },
    { x: 16, label: "16s" },
    { x: 30, label: "30s" },
    { x: 45, label: "45s+" },
  ];

  // Combine real results (when a multi-player feed is provided) with player's result
  const realEntries: DailyLeaderboardEntry[] = realFieldResults
    .filter((r) => r.solved)
    .map((r, i) => ({
      rank: i + 1,
      name: `Player ${i + 1}`,
      timeSec: r.timeUsedSec,
      elo: r.elo,
      tier: r.tier,
      isYou: false,
    }));

  if (playerResult && playerResult.solved) {
    realEntries.push({
      rank: 1,
      name: playerName,
      timeSec: playerResult.timeUsedSec,
      elo: playerResult.elo,
      tier: playerResult.tier,
      isYou: true,
    });
  }

  realEntries.sort((a, b) => {
    if (a.elo !== b.elo) return a.elo - b.elo;
    return a.timeSec - b.timeSec;
  });

  const ranked = realEntries.map((e, i) => ({ ...e, rank: i + 1 }));
  const playerEntry = ranked.find((e) => e.isYou) ?? null;

  if (ranked.length >= REAL_CURVE_MIN_PLAYERS) {
    const times = ranked.map((e) => e.timeSec);
    const curve = buildAdaptiveRealCurve(times, minX, maxX, 36);
    const betterThanPct =
      playerEntry && ranked.length > 1
        ? Number(
            (((ranked.length - playerEntry.rank) / (ranked.length - 1)) * 100).toFixed(
              1
            )
          )
        : null;

    return {
      isEstimated: false,
      rank: playerEntry?.rank ?? null,
      totalPlayers: ranked.length,
      betterThanPct,
      playerEntry,
      entries: ranked,
      curve,
      minX,
      maxX,
      playerX: playerEntry ? Math.min(maxX, Math.max(minX, playerEntry.timeSec)) : null,
      axisLabels,
    };
  }

  // Fewer than 5 real players: show calibrated analytical curve + real table only
  const { mu, sigma } = getPuzzleTimeDistributionParams(puzzle);
  const curve = buildCalibratedLogNormalCurve(mu, sigma, minX, maxX, 36);
  const betterThanPct = playerEntry
    ? Number(
        (
          (1 - normalCdf((Math.log(Math.max(0.3, playerEntry.timeSec)) - mu) / sigma)) *
          100
        ).toFixed(1)
      )
    : null;

  return {
    isEstimated: true,
    rank: playerEntry?.rank ?? null,
    totalPlayers: ranked.length,
    betterThanPct,
    playerEntry,
    entries: ranked,
    curve,
    minX,
    maxX,
    playerX: playerEntry ? Math.min(maxX, Math.max(minX, playerEntry.timeSec)) : null,
    axisLabels,
  };
}

export function buildDailyOverallLeaderboard(
  playerResults: DailyRoundResult[],
  playerName: string,
  realFieldTotals: Array<{ elo: number; timeSec: number }> = []
): DailyLeaderboardData {
  const minX = 0;
  const maxX = 2800;
  const axisLabels = [
    { x: 0, label: "0" },
    { x: 1000, label: "-1,000" },
    { x: 2000, label: "-2,000" },
    { x: 2800, label: "-2,800" },
  ];

  const entries: DailyLeaderboardEntry[] = realFieldTotals.map((t, i) => ({
    rank: i + 1,
    name: `Player ${i + 1}`,
    timeSec: t.timeSec,
    elo: t.elo,
    tier: getSpeedTier(t.timeSec / 5),
    isYou: false,
  }));

  const completed = playerResults.length === 5 && playerResults.every(Boolean);
  if (completed) {
    const totalElo = playerResults.reduce((s, r) => s + r.elo, 0);
    const totalTime = Number(
      playerResults.reduce((s, r) => s + r.timeUsedSec, 0).toFixed(1)
    );
    entries.push({
      rank: 1,
      name: playerName,
      timeSec: totalTime,
      elo: totalElo,
      tier: getSpeedTier(totalTime / 5),
      isYou: true,
    });
  }

  entries.sort((a, b) => {
    if (a.elo !== b.elo) return a.elo - b.elo;
    return a.timeSec - b.timeSec;
  });

  const ranked = entries.map((e, i) => ({ ...e, rank: i + 1 }));
  const playerEntry = ranked.find((e) => e.isYou) ?? null;

  if (ranked.length >= REAL_CURVE_MIN_PLAYERS) {
    const scores = ranked.map((e) => Math.abs(e.elo));
    const curve = buildAdaptiveRealCurve(scores, minX, maxX, 36);
    const betterThanPct =
      playerEntry && ranked.length > 1
        ? Number(
            (((ranked.length - playerEntry.rank) / (ranked.length - 1)) * 100).toFixed(
              1
            )
          )
        : null;

    return {
      isEstimated: false,
      rank: playerEntry?.rank ?? null,
      totalPlayers: ranked.length,
      betterThanPct,
      playerEntry,
      entries: ranked,
      curve,
      minX,
      maxX,
      playerX: playerEntry
        ? Math.min(maxX, Math.max(minX, Math.abs(playerEntry.elo)))
        : null,
      axisLabels,
    };
  }

  const meanAbsElo = 1750;
  const sigmaAbsElo = 420;
  const curve = buildCalibratedNormalCurve(meanAbsElo, sigmaAbsElo, minX, maxX, 36);
  const betterThanPct = playerEntry
    ? Number(
        (normalCdf((Math.abs(playerEntry.elo) - meanAbsElo) / sigmaAbsElo) * 100).toFixed(
          1
        )
      )
    : null;

  return {
    isEstimated: true,
    rank: playerEntry?.rank ?? null,
    totalPlayers: ranked.length,
    betterThanPct,
    playerEntry,
    entries: ranked,
    curve,
    minX,
    maxX,
    playerX: playerEntry
      ? Math.min(maxX, Math.max(minX, Math.abs(playerEntry.elo)))
      : null,
    axisLabels,
  };
}

export function buildTimeAttackLeaderboard(
  period: TimeAttackPeriod,
  dateKey: string,
  runs: StoredTimeAttackRun[],
  playerName: string,
  currentDeviceId = ""
): TimeAttackLeaderboardData {
  const periodLabel =
    period === "daily"
      ? `Today (${formatShortDateLabel(dateKey)})`
      : period === "weekly"
      ? `Week of ${formatWeekRangeLabel(dateKey)}`
      : "All-Time";

  const bestByPlayerAndPc = new Map<string, StoredTimeAttackRun>();
  for (const run of runs) {
    const displayName = run.playerName?.trim() || playerName;
    const devId = run.deviceId ?? currentDeviceId;
    const key = `${devId}::${displayName.toLowerCase()}`;
    const existing = bestByPlayerAndPc.get(key);
    if (!existing || compareTimeAttackRuns(run, existing) < 0) {
      bestByPlayerAndPc.set(key, run);
    }
  }

  const sorted = Array.from(bestByPlayerAndPc.values()).sort(compareTimeAttackRuns);
  const normalizedCurrentName = playerName.trim().toLowerCase();

  const entries: TimeAttackLeaderboardEntry[] = sorted.map((run, idx) => {
    const displayName = run.playerName?.trim() || playerName;
    const devId = run.deviceId ?? currentDeviceId;
    return {
      rank: idx + 1,
      name: displayName,
      solvedCount: run.solvedCount,
      score: run.score,
      avgSolveSec: run.avgSolveSec,
      isYou:
        devId === currentDeviceId &&
        displayName.toLowerCase() === normalizedCurrentName,
    };
  });

  const playerEntry = entries.find((e) => e.isYou) ?? null;

  return {
    period,
    periodLabel,
    rank: playerEntry?.rank ?? null,
    totalPlayers: entries.length,
    betterThanPct: null,
    playerEntry,
    entries,
  };
}
