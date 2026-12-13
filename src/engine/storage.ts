import type {
  DailyDayProgress,
  TimeAttackPeriod,
  TimeAttackPeriodBest,
  TimeAttackRecord,
} from "../types/puzzle";
import { containsProfanity } from "../../shared/profanity.mjs";

const DAILY_STORAGE_KEY = "blundermate_daily_v5";
const TIME_ATTACK_STORAGE_KEY = "blundermate_time_attack_v2";
const TA_RUNS_STORAGE_KEY = "blundermate_ta_runs_v1";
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

export function getIsoWeekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export interface StoredTimeAttackRun {
  id: string;
  dateKey: string;
  weekKey: string;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
  playedAt: number;
  playerName?: string;
  deviceId?: string;
}

export function compareTimeAttackRuns(
  a: StoredTimeAttackRun,
  b: StoredTimeAttackRun
): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
  if (a.avgSolveSec !== null && b.avgSolveSec !== null) {
    return a.avgSolveSec - b.avgSolveSec;
  }
  return a.playedAt - b.playedAt;
}

function deduplicateDayRuns(
  runs: StoredTimeAttackRun[],
  fallbackName: string,
  fallbackDeviceId: string
): StoredTimeAttackRun[] {
  const bestByKey = new Map<string, StoredTimeAttackRun>();
  for (const r of runs) {
    const nameKey = (r.playerName ?? fallbackName).trim().toLowerCase();
    const devKey = r.deviceId ?? fallbackDeviceId;
    const key = `${r.dateKey}::${devKey}::${nameKey}`;
    const existing = bestByKey.get(key);
    if (!existing || compareTimeAttackRuns(r, existing) < 0) {
      bestByKey.set(key, r);
    }
  }
  return Array.from(bestByKey.values()).sort(compareTimeAttackRuns).slice(0, 100);
}

export function loadTimeAttackRuns(): StoredTimeAttackRun[] {
  try {
    const raw = localStorage.getItem(TA_RUNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredTimeAttackRun[]) : [];
  } catch {
    return [];
  }
}

export function saveTimeAttackPeriodRun(
  dateKey: string,
  run: {
    solvedCount: number;
    score: number;
    avgSolveSec: number | null;
    playerName?: string;
    deviceId?: string;
  }
): string {
  const playerName = (run.playerName ?? loadPlayerName()).trim() || getGuestHandle();
  const deviceId = run.deviceId ?? getDeviceId();
  const entry: StoredTimeAttackRun = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dateKey,
    weekKey: getIsoWeekKey(dateKey),
    solvedCount: run.solvedCount,
    score: run.score,
    avgSolveSec: run.avgSolveSec,
    playedAt: Date.now(),
    playerName,
    deviceId,
  };
  const runs = [...loadTimeAttackRuns(), entry];
  const deduped = deduplicateDayRuns(runs, playerName, deviceId);
  try {
    localStorage.setItem(TA_RUNS_STORAGE_KEY, JSON.stringify(deduped));
  } catch {
    // ignore
  }
  return entry.id;
}

export function updateTimeAttackRunPlayerName(runId: string, newName: string): void {
  const clean = newName.trim();
  if (!clean) return;
  const deviceId = getDeviceId();
  const runs = loadTimeAttackRuns().map((r) =>
    r.id === runId ? { ...r, playerName: clean } : r
  );
  const deduped = deduplicateDayRuns(runs, clean, deviceId);
  try {
    localStorage.setItem(TA_RUNS_STORAGE_KEY, JSON.stringify(deduped));
  } catch {
    // ignore
  }
}

export function loadTimeAttackRunsForPeriod(
  period: TimeAttackPeriod,
  dateKey: string
): StoredTimeAttackRun[] {
  const runs = loadTimeAttackRuns();
  if (period === "daily") return runs.filter((r) => r.dateKey === dateKey);
  if (period === "weekly") {
    const weekKey = getIsoWeekKey(dateKey);
    return runs.filter((r) => r.weekKey === weekKey);
  }
  return runs;
}

export function loadTimeAttackPeriodBest(
  period: TimeAttackPeriod,
  dateKey: string
): TimeAttackPeriodBest | null {
  const runs = loadTimeAttackRunsForPeriod(period, dateKey);
  if (runs.length === 0) return null;
  const top = runs[0];
  return {
    periodKey: period === "all-time" ? "all-time" : top.dateKey,
    solvedCount: top.solvedCount,
    score: top.score,
    avgSolveSec: top.avgSolveSec,
  };
}

interface PrefsStore {
  soundEnabled?: boolean;
  playerName?: string;
  guestHandle?: string;
  deviceId?: string;
  namePrompted?: boolean;
}

function loadPrefs(): PrefsStore {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PrefsStore) : {};
  } catch {
    return {};
  }
}

function savePrefs(next: PrefsStore): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function loadSoundPref(): boolean {
  return loadPrefs().soundEnabled ?? true;
}

export function saveSoundPref(soundEnabled: boolean): void {
  savePrefs({ ...loadPrefs(), soundEnabled });
}

export function getGuestHandle(): string {
  const prefs = loadPrefs();
  if (prefs.guestHandle) return prefs.guestHandle;
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const handle = `Anonymous#${suffix}`;
  savePrefs({ ...prefs, guestHandle: handle });
  return handle;
}

export function getDeviceId(): string {
  const prefs = loadPrefs();
  if (prefs.deviceId) return prefs.deviceId;
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  savePrefs({ ...prefs, deviceId: generated });
  return generated;
}

export function hasPromptedName(): boolean {
  const prefs = loadPrefs();
  return Boolean(
    prefs.namePrompted || (prefs.playerName && prefs.playerName.trim().length > 0)
  );
}

export function loadPlayerName(): string {
  const prefs = loadPrefs();
  const name = prefs.playerName?.trim();
  return name && name.length > 0 && !containsProfanity(name)
    ? name
    : getGuestHandle();
}

export function savePlayerName(name: string): string {
  const prefs = loadPrefs();
  const clean = name.trim().slice(0, 18);
  if (!clean) {
    const guest = prefs.guestHandle || getGuestHandle();
    savePrefs({ ...prefs, guestHandle: guest, playerName: undefined, namePrompted: true });
    return guest;
  }
  if (containsProfanity(clean)) {
    const existing = prefs.playerName?.trim();
    if (existing && !containsProfanity(existing)) {
      return existing;
    }
    return prefs.guestHandle || getGuestHandle();
  }
  savePrefs({ ...prefs, playerName: clean, namePrompted: true });
  return clean;
}

export function dismissNamePrompt(): string {
  const prefs = loadPrefs();
  const guest = prefs.guestHandle || getGuestHandle();
  savePrefs({ ...prefs, guestHandle: guest, namePrompted: true });
  return prefs.playerName?.trim() || guest;
}
