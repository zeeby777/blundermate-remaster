import { describe, expect, it } from "vitest";
import puzzlesData from "./data/puzzles.json";
import { buildDailyChallenge } from "../src/engine/dailySelector";
import type { Puzzle } from "../src/types/puzzle";
import { getDailyRoundsPayload, pickTimeAttackBatch } from "./puzzles.mjs";

const puzzles = puzzlesData as Puzzle[];

describe("backend puzzle endpoints (server/puzzles.mjs)", () => {
  it("serves the exact same 5 Daily rounds as the client algorithm", () => {
    const dateKey = "2026-12-12";
    const serverPayload = getDailyRoundsPayload(dateKey);
    const expected = buildDailyChallenge(puzzles, dateKey);

    expect(serverPayload.dailyNumber).toBe(1);
    expect(serverPayload.rounds).toHaveLength(5);
    expect(serverPayload.rounds.map((r: { puzzle: Puzzle }) => r.puzzle.id)).toEqual(
      expected.map((r) => r.puzzle.id)
    );
    expect(serverPayload.rounds.map((r: { maxElo: number }) => r.maxElo)).toEqual(
      expected.map((r) => r.maxElo)
    );
  });

  it("picks small unique Time Attack batches respecting exclusions", () => {
    const batch1 = pickTimeAttackBatch(0, [], 8);
    expect(batch1).toHaveLength(8);
    const ids1 = batch1.map((p: Puzzle) => p.id);
    expect(new Set(ids1).size).toBe(8);

    const batch2 = pickTimeAttackBatch(8, ids1, 8);
    expect(batch2).toHaveLength(8);
    for (const p of batch2) {
      expect(ids1).not.toContain(p.id);
    }
  });
});
