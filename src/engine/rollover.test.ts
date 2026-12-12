import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import puzzlesData from "../../server/data/puzzles.json";
import type { DailyRoundResult, Puzzle } from "../types/puzzle";
import {
  buildDailyChallenge,
  DAILY_TOTAL_ELO,
  getDailyNumber,
  getLocalDateKey,
} from "./dailySelector";
import {
  computeDailyStreak,
  hasPromptedName,
  loadDailyStore,
  loadPlayerName,
  loadTimeAttackRunsForPeriod,
  saveDailyDay,
  savePlayerName,
  saveTimeAttackPeriodRun,
} from "./storage";
import {
  formatCountdown,
  getMsUntilNextDaily,
} from "../hooks/useNextDailyCountdown";

const puzzles = puzzlesData as Puzzle[];

function createMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function makeRoundResult(puzzleId: string, elo = -450, solved = true): DailyRoundResult {
  return {
    puzzleId,
    solved,
    timeUsedSec: 4.2,
    elo,
    maxElo: -560,
    tier: "SHARP",
    wrongAttempts: 0,
  };
}

describe("next-day & multi-day rollover", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createMockStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("increments dailyNumber strictly by 1 across year-end and DST boundaries", () => {
    const start = new Date(2026, 11, 12); // #1
    let prevNum = 0;
    for (let i = 0; i < 380; i++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = getLocalDateKey(dt);
      const num = getDailyNumber(key);
      expect(num).toBe(i + 1);
      expect(num).toBeGreaterThan(prevNum);
      prevNum = num;
    }
  });

  it("generates fresh valid -2800 Elo puzzles across consecutive days", () => {
    const start = new Date(2026, 11, 12);
    let prevIds: string[] = [];
    for (let i = 0; i < 30; i++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = getLocalDateKey(dt);
      const rounds = buildDailyChallenge(puzzles, key);
      expect(rounds).toHaveLength(5);
      expect(rounds.reduce((s, r) => s + r.maxElo, 0)).toBe(DAILY_TOTAL_ELO);
      const ids = rounds.map((r) => r.puzzle.id);
      expect(new Set(ids).size).toBe(5);
      if (i > 0) {
        expect(ids).not.toEqual(prevIds);
      }
      prevIds = ids;
    }
  });

  it("resets daily progress on the next day while keeping streak and player name", () => {
    savePlayerName("Karol");
    const day1Rounds = buildDailyChallenge(puzzles, "2026-12-12");
    saveDailyDay({
      dateKey: "2026-12-12",
      dailyNumber: getDailyNumber("2026-12-12"),
      results: day1Rounds.map((r) => makeRoundResult(r.puzzle.id)),
      completed: true,
    });

    // Next day before playing: clean slate for 2026-12-13, streak still 1, name saved
    const store = loadDailyStore();
    expect(store.days["2026-12-12"]?.completed).toBe(true);
    expect(store.days["2026-12-13"]).toBeUndefined();
    expect(computeDailyStreak("2026-12-13")).toBe(1);
    expect(loadPlayerName()).toBe("Karol");
    expect(hasPromptedName()).toBe(true);

    // Complete 2026-12-13 -> streak advances to 2
    const day2Rounds = buildDailyChallenge(puzzles, "2026-12-13");
    saveDailyDay({
      dateKey: "2026-12-13",
      dailyNumber: getDailyNumber("2026-12-13"),
      results: day2Rounds.map((r) => makeRoundResult(r.puzzle.id)),
      completed: true,
    });
    expect(computeDailyStreak("2026-12-13")).toBe(2);

    // Miss 2026-12-14 -> checking on 2026-12-15 resets streak to 0
    expect(computeDailyStreak("2026-12-15")).toBe(0);
  });

  it("rolls Time Attack daily/weekly leaderboards cleanly across Sunday->Monday", () => {
    savePlayerName("Karol");
    saveTimeAttackPeriodRun("2026-12-12", {
      solvedCount: 8,
      score: 1850,
      avgSolveSec: 5.2,
    });

    // Sunday 2026-12-13: Daily is empty, Weekly (same week) and All-Time keep Saturday's run
    expect(loadTimeAttackRunsForPeriod("daily", "2026-12-13")).toHaveLength(0);
    expect(loadTimeAttackRunsForPeriod("weekly", "2026-12-13")).toHaveLength(1);
    expect(loadTimeAttackRunsForPeriod("all-time", "2026-12-13")).toHaveLength(1);

    // Monday 2026-12-14: Weekly starts fresh (2026-W51), All-Time still keeps it
    expect(loadTimeAttackRunsForPeriod("weekly", "2026-12-14")).toHaveLength(0);
    expect(loadTimeAttackRunsForPeriod("all-time", "2026-12-14")).toHaveLength(1);
  });

  it("counts down accurately to local midnight and reaches 00:00:00 on rollover", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 23, 59, 55));
    const msBefore = getMsUntilNextDaily("2026-12-12");
    expect(msBefore).toBe(5000);
    expect(formatCountdown(msBefore)).toBe("00:00:05");

    vi.setSystemTime(new Date(2026, 11, 13, 0, 0, 2));
    const msAfter = getMsUntilNextDaily("2026-12-12");
    expect(msAfter).toBe(0);
    expect(formatCountdown(msAfter)).toBe("00:00:00");
  });
});
