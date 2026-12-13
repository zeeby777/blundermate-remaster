import { afterEach, describe, expect, it } from "vitest";
import { openBlunderDb } from "./db.mjs";

describe("SQLite database (server/db.mjs)", () => {
  const openDbs: Array<ReturnType<typeof openBlunderDb>> = [];

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  function makeDb() {
    const db = openBlunderDb(":memory:");
    openDbs.push(db);
    return db;
  }

  it("stores daily rounds, prevents duplicate device submissions, and auto-builds totals", () => {
    const db = makeDb();
    for (let i = 0; i < 5; i++) {
      db.recordDailyRound({
        dateKey: "2026-12-12",
        roundIndex: i,
        puzzleId: `p-${i}`,
        deviceId: "pc-1",
        playerName: "Karol",
        solved: true,
        timeUsedSec: 4.0,
        elo: -500,
        tier: "SHARP",
        wrongAttempts: 0,
      });
    }

    // Duplicate round 0 from same PC updates name only and keeps original score
    db.recordDailyRound({
      dateKey: "2026-12-12",
      roundIndex: 0,
      puzzleId: "p-0",
      deviceId: "pc-1",
      playerName: "Karol",
      solved: true,
      timeUsedSec: 1.0,
      elo: -700,
      tier: "INSTANT",
      wrongAttempts: 0,
    });

    const lb = db.getDailyLeaderboard("2026-12-12");
    expect(lb.rounds[0]).toHaveLength(1);
    expect(lb.rounds[0][0].elo).toBe(-500);
    expect(lb.overall).toHaveLength(1);
    expect(lb.overall[0].elo).toBe(-2500);
  });

  it("keeps only the best Time Attack score for same username on same PC", () => {
    const db = makeDb();
    db.recordTimeAttackRun({
      id: "r1",
      dateKey: "2026-12-12",
      deviceId: "pc-1",
      playerName: "Karol",
      solvedCount: 5,
      score: 1200,
      avgSolveSec: 5.5,
    });
    // Worse run from same user on same PC is ignored
    db.recordTimeAttackRun({
      id: "r2",
      dateKey: "2026-12-12",
      deviceId: "pc-1",
      playerName: "karol",
      solvedCount: 3,
      score: 700,
      avgSolveSec: 6.2,
    });
    // Better run from same user on same PC replaces old best
    db.recordTimeAttackRun({
      id: "r3",
      dateKey: "2026-12-12",
      deviceId: "pc-1",
      playerName: "Karol",
      solvedCount: 9,
      score: 2450,
      avgSolveSec: 4.1,
    });
    // Different PC with same username stays separate
    db.recordTimeAttackRun({
      id: "r4",
      dateKey: "2026-12-12",
      deviceId: "pc-2",
      playerName: "Karol",
      solvedCount: 7,
      score: 1900,
      avgSolveSec: 4.8,
    });
    // Different username on same PC stays separate
    db.recordTimeAttackRun({
      id: "r5",
      dateKey: "2026-12-12",
      deviceId: "pc-1",
      playerName: "Alex",
      solvedCount: 6,
      score: 1600,
      avgSolveSec: 5.0,
    });

    const dailyRuns = db.getTimeAttackRuns("daily", "2026-12-12");
    expect(dailyRuns.map((r) => [r.playerName, r.deviceId, r.score])).toEqual([
      ["Karol", "pc-1", 2450],
      ["Karol", "pc-2", 1900],
      ["Alex", "pc-1", 1600],
    ]);

    // Weekly deduplicates across days for same (username, pc)
    db.recordTimeAttackRun({
      id: "r6",
      dateKey: "2026-12-13",
      deviceId: "pc-1",
      playerName: "Karol",
      solvedCount: 4,
      score: 900,
      avgSolveSec: 5.9,
    });
    const weeklyRuns = db.getTimeAttackRuns("weekly", "2026-12-13");
    const karolPc1Weekly = weeklyRuns.filter(
      (r) => r.deviceId === "pc-1" && r.playerName === "Karol"
    );
    expect(karolPc1Weekly).toHaveLength(1);
    expect(karolPc1Weekly[0].score).toBe(2450);
  });

  it("reattributes player names across daily and last Time Attack run", () => {
    const db = makeDb();
    db.recordDailyRound({
      dateKey: "2026-12-12",
      roundIndex: 0,
      puzzleId: "p-0",
      deviceId: "pc-1",
      playerName: "Anonymous#1234",
      solved: true,
      timeUsedSec: 3.1,
      elo: -420,
      tier: "INSTANT",
      wrongAttempts: 0,
    });
    const runId = db.recordTimeAttackRun({
      id: "anon-run",
      dateKey: "2026-12-12",
      deviceId: "pc-1",
      playerName: "Anonymous#1234",
      solvedCount: 6,
      score: 1500,
      avgSolveSec: 4.5,
    });

    db.updatePlayerName({
      deviceId: "pc-1",
      playerName: "Karol",
      dateKey: "2026-12-12",
      lastTaRunId: runId,
    });

    const daily = db.getDailyLeaderboard("2026-12-12");
    expect(daily.rounds[0][0].name).toBe("Karol");

    const ta = db.getTimeAttackRuns("daily", "2026-12-12");
    expect(ta).toHaveLength(1);
    expect(ta[0].playerName).toBe("Karol");
  });

  it("records analytics events and builds daily and total stats summaries", () => {
    const db = makeDb();
    expect(
      db.recordAnalyticsEvent({
        eventName: "page_view",
        mode: "daily",
        dateKey: "2026-12-12",
        deviceId: "pc-1",
        meta: { path: "/daily" },
      })
    ).toBe(true);
    expect(
      db.recordAnalyticsEvent({
        eventName: "daily_start",
        mode: "daily",
        dateKey: "2026-12-12",
        deviceId: "pc-1",
        meta: { roundIndex: 0 },
      })
    ).toBe(true);
    expect(
      db.recordAnalyticsEvent({
        eventName: "daily_share",
        mode: "daily",
        dateKey: "2026-12-12",
        deviceId: "pc-2",
      })
    ).toBe(true);
    expect(
      db.recordAnalyticsEvent({
        eventName: "unknown_junk",
        dateKey: "2026-12-12",
        deviceId: "pc-1",
      })
    ).toBe(false);

    const stats = db.getStatsSummary(7);
    expect(stats.totals.uniqueDevices).toBe(2);
    expect(stats.totals.pageViews).toBe(1);
    expect(stats.totals.shares).toBe(1);
    expect(stats.daily[0]).toMatchObject({
      dateKey: "2026-12-12",
      uniqueDevices: 2,
      pageViews: 1,
      dailyStarts: 1,
      shares: 1,
    });
  });

  it("scrubs profane or slur nicknames to Anonymous on daily and Time Attack writes", () => {
    const db = makeDb();
    db.recordDailyRound({
      dateKey: "2026-12-12",
      roundIndex: 0,
      puzzleId: "p-0",
      deviceId: "pc-bad",
      playerName: "n1gg3r_boy",
      solved: true,
      timeUsedSec: 3.5,
      elo: -400,
      tier: "INSTANT",
      wrongAttempts: 0,
    });
    db.recordTimeAttackRun({
      id: "bad-ta",
      dateKey: "2026-12-12",
      deviceId: "pc-bad",
      playerName: "f.u.c.k",
      solvedCount: 5,
      score: 1200,
      avgSolveSec: 4.5,
    });

    const daily = db.getDailyLeaderboard("2026-12-12");
    expect(daily.rounds[0][0].name).toBe("Anonymous");

    const ta = db.getTimeAttackRuns("daily", "2026-12-12");
    expect(ta[0].playerName).toBe("Anonymous");
  });
});
