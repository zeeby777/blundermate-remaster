import type {
  DailyRoundConfig,
  GameMode,
  Puzzle,
  SpeedTier,
  TimeAttackPeriod,
} from "../types/puzzle";
import { getLocalDateKey } from "./dailySelector";
import { getDeviceId, type StoredTimeAttackRun } from "./storage";

export interface RemoteDailyPuzzlesResponse {
  dateKey: string;
  dailyNumber: number;
  rounds: DailyRoundConfig[];
}

export async function fetchDailyPuzzles(
  dateKey: string
): Promise<RemoteDailyPuzzlesResponse | null> {
  try {
    const res = await fetch(
      `/api/daily-puzzles/${encodeURIComponent(dateKey)}`
    );
    if (!res.ok) return null;
    return (await res.json()) as RemoteDailyPuzzlesResponse;
  } catch {
    return null;
  }
}

export async function fetchTimeAttackBatch(payload: {
  solvedCount: number;
  excludeIds: string[];
  limit?: number;
}): Promise<Puzzle[] | null> {
  try {
    const res = await fetch("/api/time-attack/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { puzzles?: Puzzle[] };
    return Array.isArray(data.puzzles) ? data.puzzles : null;
  } catch {
    return null;
  }
}

export interface RemoteDailyRoundEntry {
  puzzleId: string;
  deviceId: string;
  name: string;
  solved: boolean;
  timeUsedSec: number;
  elo: number;
  tier: SpeedTier;
}

export interface RemoteDailyTotalEntry {
  deviceId: string;
  name: string;
  elo: number;
  timeSec: number;
  tier: SpeedTier;
}

export interface RemoteDailyLeaderboard {
  rounds: RemoteDailyRoundEntry[][];
  overall: RemoteDailyTotalEntry[];
}

export async function fetchDailyLeaderboard(
  dateKey: string
): Promise<RemoteDailyLeaderboard | null> {
  try {
    const res = await fetch(`/api/daily/${encodeURIComponent(dateKey)}`);
    if (!res.ok) return null;
    return (await res.json()) as RemoteDailyLeaderboard;
  } catch {
    return null;
  }
}

export async function submitDailyRoundApi(payload: {
  dateKey: string;
  roundIndex: number;
  puzzleId: string;
  deviceId: string;
  playerName: string;
  solved: boolean;
  timeUsedSec: number;
  elo: number;
  tier: SpeedTier;
  wrongAttempts: number;
}): Promise<boolean> {
  try {
    const res = await fetch("/api/daily/round", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchTimeAttackRunsApi(
  period: TimeAttackPeriod,
  dateKey: string
): Promise<StoredTimeAttackRun[] | null> {
  try {
    const params = new URLSearchParams({ period, dateKey });
    const res = await fetch(`/api/time-attack?${params.toString()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { runs?: StoredTimeAttackRun[] };
    return Array.isArray(data.runs) ? data.runs : null;
  } catch {
    return null;
  }
}

export async function submitTimeAttackRunApi(payload: {
  id: string;
  dateKey: string;
  weekKey: string;
  deviceId: string;
  playerName: string;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
}): Promise<boolean> {
  try {
    const res = await fetch("/api/time-attack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncPlayerNameApi(payload: {
  deviceId: string;
  playerName: string;
  dateKey: string;
  lastTaRunId?: string;
}): Promise<boolean> {
  try {
    const res = await fetch("/api/player-name", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type AnalyticsEventName =
  | "page_view"
  | "daily_start"
  | "daily_skip"
  | "daily_share"
  | "time_attack_start"
  | "time_attack_share"
  | "rules_open"
  | "leaderboard_open";

export function trackEvent(
  eventName: AnalyticsEventName,
  options?: {
    mode?: GameMode;
    dateKey?: string;
    meta?: Record<string, string | number | boolean>;
  }
): void {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify({
      eventName,
      mode: options?.mode,
      dateKey: options?.dateKey ?? getLocalDateKey(),
      deviceId: getDeviceId(),
      meta: options?.meta,
    });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/event", blob)) return;
    }
    void fetch("/api/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
  } catch {
    // ignore analytics errors
  }
}
