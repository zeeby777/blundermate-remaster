import { describe, expect, it } from "vitest";
import puzzlesData from "../../server/data/puzzles.json";
import type { DailyRoundResult, Puzzle } from "../types/puzzle";
import { buildDailyChallenge, calculateDailyRoundElo } from "./dailySelector";
import {
  buildAdaptiveRealCurve,
  buildDailyOverallLeaderboard,
  buildPuzzleLeaderboard,
  buildTimeAttackLeaderboard,
  formatWeekRangeLabel,
  REAL_CURVE_MIN_PLAYERS,
  selectLeaderboardWindow,
} from "./leaderboard";
import type { StoredTimeAttackRun } from "./storage";

const puzzles = puzzlesData as Puzzle[];

describe("leaderboard & curve calibration", () => {
  it("uses calibrated curve with no fake table rows when fewer than 5 real players exist", () => {
    const rounds = buildDailyChallenge(puzzles, "2026-12-12");
    const cfg = rounds[2];

    const fast = calculateDailyRoundElo(1.5, cfg.maxElo);
    const playerRes: DailyRoundResult = {
      puzzleId: cfg.puzzle.id,
      solved: true,
      timeUsedSec: 1.5,
      elo: fast.elo,
      maxElo: cfg.maxElo,
      tier: fast.tier,
      wrongAttempts: 0,
    };

    const lb = buildPuzzleLeaderboard(cfg.puzzle, playerRes, "Karol", [], cfg.maxElo);
    expect(lb.isEstimated).toBe(true);
    expect(lb.entries).toHaveLength(1);
    expect(lb.entries[0].name).toBe("Karol");
    expect(lb.curve).toHaveLength(36);
    expect(lb.betterThanPct).toBeGreaterThan(75);

    const penalized = buildPuzzleLeaderboard(
      cfg.puzzle,
      { ...playerRes, elo: fast.elo + 200, wrongAttempts: 2 },
      "Karol",
      [],
      cfg.maxElo
    );
    expect(penalized.betterThanPct!).toBeLessThan(lb.betterThanPct!);

    const slow = calculateDailyRoundElo(34, cfg.maxElo);
    const slowLb = buildPuzzleLeaderboard(
      cfg.puzzle,
      { ...playerRes, timeUsedSec: 34, elo: slow.elo, tier: slow.tier },
      "Karol",
      [],
      cfg.maxElo
    );
    expect(slowLb.betterThanPct!).toBeLessThan(25);
  });

  it("switches to real data and smooths the curve once 5 real players exist", () => {
    const rounds = buildDailyChallenge(puzzles, "2026-12-12");
    const cfg = rounds[1];

    const makeRes = (timeUsedSec: number): DailyRoundResult => {
      const { elo, tier } = calculateDailyRoundElo(timeUsedSec, cfg.maxElo);
      return {
        puzzleId: cfg.puzzle.id,
        solved: true,
        timeUsedSec,
        elo,
        maxElo: cfg.maxElo,
        tier,
        wrongAttempts: 0,
      };
    };

    const fourOther = [2.1, 8.4, 15.0, 42.0].map(makeRes);
    const you = makeRes(5.0);

    const lb = buildPuzzleLeaderboard(cfg.puzzle, you, "Karol", fourOther);
    expect(REAL_CURVE_MIN_PLAYERS).toBe(5);
    expect(lb.isEstimated).toBe(false);
    expect(lb.totalPlayers).toBe(5);
    expect(lb.rank).toBe(2);
    expect(lb.betterThanPct).toBe(75);
    expect(lb.entries).toHaveLength(5);

    // Ensure 5 jagged points produce a smooth curve without sudden zero-dips between close neighbors
    const smooth = buildAdaptiveRealCurve([2, 10, 12, 30, 44], 0, 48, 36);
    expect(smooth).toHaveLength(36);
    for (let i = 1; i < smooth.length; i++) {
      expect(Math.abs(smooth[i].density - smooth[i - 1].density)).toBeLessThan(0.3);
    }
  });

  it("switches overall daily leaderboard to real data at 5+ real players", () => {
    const rounds = buildDailyChallenge(puzzles, "2026-12-12");
    const results: DailyRoundResult[] = rounds.map((cfg) => {
      const { elo, tier } = calculateDailyRoundElo(6.0, cfg.maxElo);
      return {
        puzzleId: cfg.puzzle.id,
        solved: true,
        timeUsedSec: 6.0,
        elo,
        maxElo: cfg.maxElo,
        tier,
        wrongAttempts: 0,
      };
    });

    const est = buildDailyOverallLeaderboard(results, "Karol");
    expect(est.isEstimated).toBe(true);
    expect(est.entries).toHaveLength(1);

    const realOthers = [
      { elo: -1400, timeSec: 90 },
      { elo: -1800, timeSec: 65 },
      { elo: -2150, timeSec: 44 },
      { elo: -2650, timeSec: 20 },
    ];
    const real = buildDailyOverallLeaderboard(results, "Karol", realOthers);
    expect(real.isEstimated).toBe(false);
    expect(real.totalPlayers).toBe(5);
  });

  it("excludes skipped rounds from puzzle speed curves while keeping 0 Elo totals", () => {
    const rounds = buildDailyChallenge(puzzles, "2026-12-12");
    const skipped: DailyRoundResult = {
      puzzleId: rounds[0].puzzle.id,
      solved: false,
      timeUsedSec: 0.4,
      elo: 0,
      maxElo: rounds[0].maxElo,
      tier: "FOUND",
      wrongAttempts: 0,
    };

    const puzzleLb = buildPuzzleLeaderboard(rounds[0].puzzle, skipped, "Karol");
    expect(puzzleLb.entries).toHaveLength(0);
    expect(puzzleLb.playerX).toBeNull();
    expect(puzzleLb.betterThanPct).toBeNull();
  });

  it("keeps only the best Time Attack score for the same username on the same PC", () => {
    const runs: StoredTimeAttackRun[] = [
      {
        id: "1",
        dateKey: "2026-12-12",
        weekKey: "2026-W50",
        solvedCount: 5,
        score: 1200,
        avgSolveSec: 6.1,
        playedAt: 1,
        playerName: "Karol",
        deviceId: "pc-1",
      },
      {
        id: "2",
        dateKey: "2026-12-12",
        weekKey: "2026-W50",
        solvedCount: 9,
        score: 2450,
        avgSolveSec: 4.3,
        playedAt: 2,
        playerName: "karol",
        deviceId: "pc-1",
      },
      {
        id: "3",
        dateKey: "2026-12-12",
        weekKey: "2026-W50",
        solvedCount: 7,
        score: 1900,
        avgSolveSec: 5.0,
        playedAt: 3,
        playerName: "Karol",
        deviceId: "pc-2",
      },
      {
        id: "4",
        dateKey: "2026-12-12",
        weekKey: "2026-W50",
        solvedCount: 6,
        score: 1600,
        avgSolveSec: 5.4,
        playedAt: 4,
        playerName: "Alex",
        deviceId: "pc-1",
      },
    ];

    const lb = buildTimeAttackLeaderboard(
      "daily",
      "2026-12-12",
      runs,
      "Karol",
      "pc-1"
    );
    expect(lb.entries).toHaveLength(3);
    expect(lb.entries.map((e) => [e.name, e.score, e.isYou])).toEqual([
      ["karol", 2450, true],
      ["Karol", 1900, false],
      ["Alex", 1600, false],
    ]);
    expect(lb.rank).toBe(1);
  });

  it("formats readable week ranges and windows leaderboards to top 8 plus player neighbors", () => {
    expect(formatWeekRangeLabel("2026-12-12")).toBe("Dec 7–13");
    expect(formatWeekRangeLabel("2026-12-02")).toBe("Nov 30 – Dec 6");

    const rows = Array.from({ length: 18 }, (_, i) => ({
      rank: i + 1,
      name: `P${i + 1}`,
      isYou: i + 1 === 14,
    }));

    const windowed = selectLeaderboardWindow(rows, 8);
    expect(windowed.map((r) => r.rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15,
    ]);

    const taLb = buildTimeAttackLeaderboard(
      "weekly",
      "2026-12-12",
      [],
      "Karol",
      "pc-1"
    );
    expect(taLb.periodLabel).toBe("Week of Dec 7–13");
  });
});
