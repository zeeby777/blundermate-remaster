import type { DailyDayProgress, TimeAttackRecord } from "../types/puzzle";

const DAILY_STORAGE_KEY = "blundermate_daily_v3";
const TIME_ATTACK_STORAGE_KEY = "blundermate_time_attack_v2";
const PREFS_STORAGE_KEY = "blundermate_prefs_v2";

export interface DailyStore {
  days: Record<string, DailyDayProgress>;
}

export function loadDailyStore(): DailyStore {
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return { days: {} };
    const parsed = JSON.parse(raw) as DailyStore;
    return parsed && typeof parsed.days === "object" ? parsed : { days: {} };
  } catch {
    return { days: {} };
  }
}

export function saveDailyDay(progress: DailyDayProgress): void {
  const store = loadDailyStore();
  store.days[progress.dateKey] = progress;
  try {
    localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

export function computeDailyStreak(todayKey: string): number {
  const store = loadDailyStore();
  const completedKeys = Object.values(store.days)
    .filter((d) => d.completed && d.results.some((r) => r.solved))
    .map((d) => d.dateKey);

  if (completedKeys.length === 0) return 0;

  const completedSet = new Set(completedKeys);
  const [y, m, d] = todayKey.split("-").map(Number);
  const cursor = new Date(y, m - 1, d);

  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`;

  if (!completedSet.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (completedSet.has(fmt(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

const EMPTY_RECORD: TimeAttackRecord = {
  bestSolved: 0,
  bestScore: 0,
  fastestSolveSec: null,
  hardestSolvedRating: 0,
  totalRuns: 0,
};

export function loadTimeAttackRecord(): TimeAttackRecord {
  try {
    const raw = localStorage.getItem(TIME_ATTACK_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TimeAttackRecord) : { ...EMPTY_RECORD };
  } catch {
    return { ...EMPTY_RECORD };
  }
}

export function updateTimeAttackRecord(run: {
  solvedCount: number;
  score: number;
  fastestSolveSec: number | null;
  hardestRating: number;
}): TimeAttackRecord {
  const prev = loadTimeAttackRecord();
  const next: TimeAttackRecord = {
    bestSolved: Math.max(prev.bestSolved, run.solvedCount),
    bestScore: Math.max(prev.bestScore, run.score),
    fastestSolveSec:
      run.fastestSolveSec !== null
        ? prev.fastestSolveSec !== null
          ? Math.min(prev.fastestSolveSec, run.fastestSolveSec)
          : run.fastestSolveSec
        : prev.fastestSolveSec,
    hardestSolvedRating: Math.max(prev.hardestSolvedRating, run.hardestRating),
    totalRuns: prev.totalRuns + 1,
  };
  try {
    localStorage.setItem(TIME_ATTACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSoundPref(): boolean {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { soundEnabled?: boolean };
    return parsed.soundEnabled ?? true;
  } catch {
    return true;
  }
}

export function saveSoundPref(soundEnabled: boolean): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ soundEnabled }));
  } catch {
    // ignore
  }
}
