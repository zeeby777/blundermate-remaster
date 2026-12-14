import { describe, expect, it } from "vitest";
import puzzlesData from "../../server/data/puzzles.json";
import type { Puzzle } from "../types/puzzle";
import {
  buildDailyChallenge,
  calculateDailyRoundElo,
  DAILY_MIN_ELO_PER_GAME,
  DAILY_TAPER_END_SEC,
  DAILY_TOTAL_ELO,
  getDailyEloTitle,
  getDailyNumber,
  getSpeedTier,
  getTimeAttackBonus,
  pickTimeAttackPuzzle,
} from "./dailySelector";

const puzzles = puzzlesData as Puzzle[];

describe("dailySelector", () => {
  it("builds a deterministic 5-round daily challenge summing to -3000 Elo", () => {
    const dayA1 = buildDailyChallenge(puzzles, "2026-12-11");
    const dayA2 = buildDailyChallenge(puzzles, "2026-12-11");
    const dayB = buildDailyChallenge(puzzles, "2026-12-12");

    expect(dayA1).toHaveLength(5);
    expect(dayA1.map((r) => r.puzzle.id)).toEqual(dayA2.map((r) => r.puzzle.id));
    expect(new Set(dayA1.map((r) => r.puzzle.id)).size).toBe(5);
    expect(dayB.map((r) => r.puzzle.id)).not.toEqual(dayA1.map((r) => r.puzzle.id));
    expect(dayA1.map((r) => r.puzzle.difficultyTier)).toEqual([
      "Easy",
      "Medium",
      "Hard",
      "Very Hard",
      "Diabolical",
    ]);

    const totalMax = dayA1.reduce((sum, r) => sum + r.maxElo, 0);
    expect(totalMax).toBe(DAILY_TOTAL_ELO);

    // Harder rounds yield more negative max Elo
    for (let i = 1; i < dayA1.length; i++) {
      expect(dayA1[i].puzzle.difficultyScore).toBeGreaterThanOrEqual(
        dayA1[i - 1].puzzle.difficultyScore
      );
      expect(dayA1[i].maxElo).toBeLessThanOrEqual(dayA1[i - 1].maxElo);
    }
  });

  it("tapers negative Elo to a -100 floor at 43.5s", () => {
    const maxElo = -650;
    expect(calculateDailyRoundElo(0.5, maxElo)).toEqual({
      elo: maxElo,
      tier: "INSTANT",
    });
    expect(calculateDailyRoundElo(1.5, maxElo).elo).toBe(maxElo);

    const mid = calculateDailyRoundElo(12.25, maxElo);
    expect(mid.elo).toBeLessThan(DAILY_MIN_ELO_PER_GAME);
    expect(mid.elo).toBeGreaterThan(maxElo);

    expect(calculateDailyRoundElo(DAILY_TAPER_END_SEC, maxElo).elo).toBe(
      DAILY_MIN_ELO_PER_GAME
    );
    expect(calculateDailyRoundElo(120, maxElo).elo).toBe(
      DAILY_MIN_ELO_PER_GAME
    );
  });

  it("assigns speed tiers and overall Elo titles correctly", () => {
    expect(getSpeedTier(2.0)).toBe("INSTANT");
    expect(getSpeedTier(5.5)).toBe("SHARP");
    expect(getSpeedTier(12.0)).toBe("CLEAN");
    expect(getSpeedTier(25.0)).toBe("STEADY");
    expect(getSpeedTier(45.0)).toBe("FOUND");

    expect(getDailyEloTitle(-2800).title).toBe("Anti-Magnus");
    expect(getDailyEloTitle(-2720).title).toBe("Super Anti-GM");
    expect(getDailyEloTitle(-2550).title).toBe("Anti-GM");
    expect(getDailyEloTitle(-2350).title).toBe("Anti-IM");
    expect(getDailyEloTitle(-2120).title).toBe("Anti-FM");
    expect(getDailyEloTitle(-1950).title).toBe("Anti-NM");
    expect(getDailyEloTitle(-1600).title).toBe("Matchfixer");
    expect(getDailyEloTitle(-1000).title).toBe("Sandbagger");
    expect(getDailyEloTitle(-800).title).toBe("Good Player");
  });

  it("computes daily number and time attack bonuses", () => {
    expect(getDailyNumber("2026-12-12")).toBe(1);
    expect(getDailyNumber("2026-12-16")).toBe(5);
    expect(getTimeAttackBonus("Easy")).toBe(4);
    expect(getTimeAttackBonus("Medium")).toBe(6);
    expect(getTimeAttackBonus("Hard")).toBe(8);
    expect(getTimeAttackBonus("Very Hard")).toBe(10);
    expect(getTimeAttackBonus("Diabolical")).toBe(12);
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
