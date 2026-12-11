import { describe, expect, it } from "vitest";
import puzzlesData from "../data/puzzles.json";
import type { Puzzle } from "../types/puzzle";
import {
  buildDailyChallenge,
  calculateDailyRoundScore,
  DAILY_MIN_POINTS_PER_GAME,
  DAILY_TAPER_END_SEC,
  DAILY_TOTAL_POINTS,
  getDailyNumber,
  getSpeedTier,
  getTimeAttackBonus,
  pickTimeAttackPuzzle,
} from "./dailySelector";

const puzzles = puzzlesData as Puzzle[];

describe("dailySelector", () => {
  it("builds a deterministic 5-round daily challenge summing to 1000 max points", () => {
    const dayA1 = buildDailyChallenge(puzzles, "2026-12-11");
    const dayA2 = buildDailyChallenge(puzzles, "2026-12-11");
    const dayB = buildDailyChallenge(puzzles, "2026-12-12");

    expect(dayA1).toHaveLength(5);
    expect(dayA1.map((r) => r.puzzle.id)).toEqual(dayA2.map((r) => r.puzzle.id));
    expect(new Set(dayA1.map((r) => r.puzzle.id)).size).toBe(5);
    expect(dayB.map((r) => r.puzzle.id)).not.toEqual(dayA1.map((r) => r.puzzle.id));

    const totalMax = dayA1.reduce((sum, r) => sum + r.maxPoints, 0);
    expect(totalMax).toBe(DAILY_TOTAL_POINTS);

    // Monotonically harder rounds yield higher max points
    for (let i = 1; i < dayA1.length; i++) {
      expect(dayA1[i].puzzle.difficultyScore).toBeGreaterThanOrEqual(
        dayA1[i - 1].puzzle.difficultyScore
      );
      expect(dayA1[i].maxPoints).toBeGreaterThanOrEqual(dayA1[i - 1].maxPoints);
    }
  });

  it("tapers points down to a 50-point floor at 45s", () => {
    const maxPts = 250;
    expect(calculateDailyRoundScore(0.5, maxPts)).toEqual({
      points: maxPts,
      tier: "INSTANT",
    });
    expect(calculateDailyRoundScore(1.5, maxPts).points).toBe(maxPts);

    const mid = calculateDailyRoundScore(23.25, maxPts);
    expect(mid.points).toBeGreaterThan(DAILY_MIN_POINTS_PER_GAME);
    expect(mid.points).toBeLessThan(maxPts);

    expect(calculateDailyRoundScore(DAILY_TAPER_END_SEC, maxPts).points).toBe(
      DAILY_MIN_POINTS_PER_GAME
    );
    expect(calculateDailyRoundScore(120, maxPts).points).toBe(
      DAILY_MIN_POINTS_PER_GAME
    );
  });

  it("assigns the expected speed tiers across completion times", () => {
    expect(getSpeedTier(2.0)).toBe("INSTANT");
    expect(getSpeedTier(5.5)).toBe("SHARP");
    expect(getSpeedTier(12.0)).toBe("CLEAN");
    expect(getSpeedTier(25.0)).toBe("STEADY");
    expect(getSpeedTier(45.0)).toBe("FOUND");
  });

  it("computes daily number and time attack bonuses", () => {
    expect(getDailyNumber("2026-12-07")).toBe(1);
    expect(getDailyNumber("2026-12-11")).toBe(5);
    expect(getTimeAttackBonus("Easy")).toBe(4);
    expect(getTimeAttackBonus("Medium")).toBe(6);
    expect(getTimeAttackBonus("Hard")).toBe(8);
    expect(getTimeAttackBonus("Diabolical")).toBe(10);
  });

  it("picks unseen puzzles in Time Attack and resets gracefully when exhausted", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const p = pickTimeAttackPuzzle(puzzles, seen, i);
      expect(seen.has(p.id)).toBe(false);
      seen.add(p.id);
    }
    expect(seen.size).toBe(20);

    const allSeen = new Set(puzzles.map((p) => p.id));
    const next = pickTimeAttackPuzzle(puzzles, allSeen, 10);
    expect(next).toBeDefined();
    expect(allSeen.size).toBe(0);
  });
});
