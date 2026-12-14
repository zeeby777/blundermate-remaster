import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sanitizeNickname } from "../shared/profanity.mjs";

const TIER_THRESHOLDS = [
  [3.5, "INSTANT"],
  [8.0, "SHARP"],
  [16.0, "CLEAN"],
  [30.0, "STEADY"],
];

function getSpeedTier(timeSec) {
  for (const [limit, tier] of TIER_THRESHOLDS) {
    if (timeSec <= limit) return tier;
  }
  return "FOUND";
}

export function getIsoWeekKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function isBetterTaRun(candidate, existing) {
  if (candidate.score !== existing.score) {
    return candidate.score > existing.score;
  }
  if (candidate.solvedCount !== existing.solvedCount) {
    return candidate.solvedCount > existing.solvedCount;
  }
  if (candidate.avgSolveSec !== null && existing.avgSolveSec !== null) {
    return candidate.avgSolveSec < existing.avgSolveSec;
  }
  return false;
}

function sanitizeName(raw) {
  return sanitizeNickname(raw, "Anonymous");
}

export function openBlunderDb(dbPath = "data/blundermate.db") {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS daily_rounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      round_index INTEGER NOT NULL CHECK (round_index BETWEEN 0 AND 4),
      puzzle_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      solved INTEGER NOT NULL CHECK (solved IN (0, 1)),
      time_sec REAL NOT NULL,
      elo INTEGER NOT NULL,
      tier TEXT NOT NULL,
      wrong_attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(date_key, round_index, device_id)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_rounds_date_round
      ON daily_rounds (date_key, round_index, elo ASC, time_sec ASC);

    CREATE TABLE IF NOT EXISTS daily_totals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      device_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      total_elo INTEGER NOT NULL,
      total_time_sec REAL NOT NULL,
      tier TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(date_key, device_id)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_totals_date
      ON daily_totals (date_key, total_elo ASC, total_time_sec ASC);

    CREATE TABLE IF NOT EXISTS time_attack_runs (
      id TEXT PRIMARY KEY,
      date_key TEXT NOT NULL,
      week_key TEXT NOT NULL,
      device_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      solved_count INTEGER NOT NULL,
      score INTEGER NOT NULL,
      avg_solve_sec REAL,
      played_at INTEGER NOT NULL,
      UNIQUE(date_key, device_id, normalized_name)
    );

    CREATE INDEX IF NOT EXISTS idx_ta_runs_period
      ON time_attack_runs (date_key, week_key, score DESC, solved_count DESC);

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT NOT NULL,
      mode TEXT,
      date_key TEXT NOT NULL,
      device_id TEXT NOT NULL,
      meta TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_analytics_date_event
      ON analytics_events (date_key, event_name);
  `);

  const stmtUpsertDailyRound = db.prepare(`
    INSERT INTO daily_rounds (
      date_key, round_index, puzzle_id, device_id, player_name,
      solved, time_sec, elo, tier, wrong_attempts, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date_key, round_index, device_id) DO UPDATE SET
      player_name = excluded.player_name,
      updated_at = excluded.updated_at
  `);

  const stmtSummarizeDay = db.prepare(`
    SELECT COUNT(*) AS cnt, SUM(elo) AS total_elo, SUM(time_sec) AS total_time
    FROM daily_rounds
    WHERE date_key = ? AND device_id = ?
  `);

  const stmtUpsertDailyTotal = db.prepare(`
    INSERT INTO daily_totals (
      date_key, device_id, player_name, total_elo, total_time_sec,
      tier, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date_key, device_id) DO UPDATE SET
      player_name = excluded.player_name,
      total_elo = excluded.total_elo,
      total_time_sec = excluded.total_time_sec,
      tier = excluded.tier,
      updated_at = excluded.updated_at
  `);

  const stmtGetDailyRounds = db.prepare(`
    SELECT round_index, puzzle_id, device_id, player_name, solved, time_sec, elo, tier
    FROM daily_rounds
    WHERE date_key = ? AND solved = 1
    ORDER BY round_index ASC, elo ASC, time_sec ASC
  `);

  const stmtGetDailyTotals = db.prepare(`
    SELECT device_id, player_name, total_elo, total_time_sec, tier
    FROM daily_totals
    WHERE date_key = ?
    ORDER BY total_elo ASC, total_time_sec ASC
  `);

  const stmtFindExistingTaDay = db.prepare(`
    SELECT id, solved_count, score, avg_solve_sec
    FROM time_attack_runs
    WHERE date_key = ? AND device_id = ? AND normalized_name = ?
  `);

  const stmtInsertTa = db.prepare(`
    INSERT INTO time_attack_runs (
      id, date_key, week_key, device_id, player_name, normalized_name,
      solved_count, score, avg_solve_sec, played_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtUpdateTaById = db.prepare(`
    UPDATE time_attack_runs
    SET player_name = ?, solved_count = ?, score = ?, avg_solve_sec = ?, played_at = ?
    WHERE id = ?
  `);

  const stmtGetTaDaily = db.prepare(`
    SELECT id, date_key, week_key, device_id, player_name, solved_count, score, avg_solve_sec, played_at
    FROM time_attack_runs
    WHERE date_key = ?
    ORDER BY score DESC, solved_count DESC, avg_solve_sec ASC
  `);

  const stmtGetTaWeekly = db.prepare(`
    SELECT id, date_key, week_key, device_id, player_name, solved_count, score, avg_solve_sec, played_at
    FROM time_attack_runs
    WHERE week_key = ?
    ORDER BY score DESC, solved_count DESC, avg_solve_sec ASC
  `);

  const stmtGetTaAll = db.prepare(`
    SELECT id, date_key, week_key, device_id, player_name, solved_count, score, avg_solve_sec, played_at
    FROM time_attack_runs
    ORDER BY score DESC, solved_count DESC, avg_solve_sec ASC
    LIMIT 1000
  `);

  const stmtRenameDailyRounds = db.prepare(`
    UPDATE daily_rounds SET player_name = ?, updated_at = ?
    WHERE device_id = ? AND date_key = ?
  `);

  const stmtRenameDailyTotals = db.prepare(`
    UPDATE daily_totals SET player_name = ?, updated_at = ?
    WHERE device_id = ? AND date_key = ?
  `);

  const stmtGetTaById = db.prepare(`
    SELECT id, date_key, device_id, solved_count, score, avg_solve_sec, played_at
    FROM time_attack_runs
    WHERE id = ?
  `);

  const stmtDeleteTaById = db.prepare(`
    DELETE FROM time_attack_runs WHERE id = ?
  `);

  const stmtReattributeTaById = db.prepare(`
    UPDATE time_attack_runs
    SET player_name = ?, normalized_name = ?
    WHERE id = ?
  `);

  const stmtInsertEvent = db.prepare(`
    INSERT INTO analytics_events (
      event_name, mode, date_key, device_id, meta, created_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const stmtStatsTotals = db.prepare(`
    SELECT
      (SELECT COUNT(DISTINCT device_id) FROM analytics_events) AS unique_devices,
      (SELECT COUNT(*) FROM analytics_events WHERE event_name = 'page_view') AS page_views,
      (SELECT COUNT(*) FROM daily_rounds) AS daily_rounds,
      (SELECT COUNT(*) FROM daily_rounds WHERE solved = 0) AS daily_skips,
      (SELECT COUNT(*) FROM daily_totals) AS daily_completed,
      (SELECT COUNT(*) FROM time_attack_runs) AS ta_runs,
      (SELECT COUNT(*) FROM analytics_events WHERE event_name IN ('daily_share', 'time_attack_share')) AS shares
  `);

  const stmtStatsEventsByDay = db.prepare(`
    SELECT
      date_key,
      COUNT(DISTINCT device_id) AS unique_devices,
      SUM(CASE WHEN event_name = 'page_view' THEN 1 ELSE 0 END) AS page_views,
      SUM(CASE WHEN event_name = 'daily_start' THEN 1 ELSE 0 END) AS daily_starts,
      SUM(CASE WHEN event_name = 'time_attack_start' THEN 1 ELSE 0 END) AS ta_starts,
      SUM(CASE WHEN event_name IN ('daily_share', 'time_attack_share') THEN 1 ELSE 0 END) AS shares
    FROM analytics_events
    GROUP BY date_key
    ORDER BY date_key DESC
    LIMIT ?
  `);

  const stmtStatsDailyByDay = db.prepare(`
    SELECT
      r.date_key,
      COUNT(*) AS rounds_played,
      SUM(CASE WHEN r.solved = 0 THEN 1 ELSE 0 END) AS skips,
      (SELECT COUNT(*) FROM daily_totals t WHERE t.date_key = r.date_key) AS completed_days
    FROM daily_rounds r
    GROUP BY r.date_key
    ORDER BY r.date_key DESC
    LIMIT ?
  `);

  const stmtStatsTaByDay = db.prepare(`
    SELECT date_key, COUNT(*) AS runs, MAX(score) AS top_score
    FROM time_attack_runs
    GROUP BY date_key
    ORDER BY date_key DESC
    LIMIT ?
  `);

  function recordDailyRound({
    dateKey,
    roundIndex,
    puzzleId,
    deviceId,
    playerName,
    solved,
    timeUsedSec,
    elo,
    tier,
    wrongAttempts = 0,
  }) {
    const now = Date.now();
    const cleanName = sanitizeName(playerName);
    const solvedInt = solved ? 1 : 0;

    db.exec("BEGIN IMMEDIATE");
    try {
      stmtUpsertDailyRound.run(
        dateKey,
        roundIndex,
        String(puzzleId),
        String(deviceId),
        cleanName,
        solvedInt,
        Number(timeUsedSec),
        Math.round(Number(elo)),
        String(tier),
        Math.max(0, Math.round(Number(wrongAttempts))),
        now,
        now
      );

      const summary = stmtSummarizeDay.get(dateKey, String(deviceId));
      if (summary && Number(summary.cnt) === 5) {
        const totalTime = Number(Number(summary.total_time).toFixed(1));
        const totalElo = Math.round(Number(summary.total_elo));
        stmtUpsertDailyTotal.run(
          dateKey,
          String(deviceId),
          cleanName,
          totalElo,
          totalTime,
          getSpeedTier(totalTime / 5),
          now,
          now
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  function getDailyLeaderboard(dateKey) {
    const rounds = [[], [], [], [], []];
    for (const row of stmtGetDailyRounds.all(dateKey)) {
      const idx = Number(row.round_index);
      if (idx >= 0 && idx <= 4) {
        rounds[idx].push({
          puzzleId: row.puzzle_id,
          deviceId: row.device_id,
          name: row.player_name,
          solved: row.solved === 1,
          timeUsedSec: Number(row.time_sec),
          elo: Number(row.elo),
          tier: row.tier,
        });
      }
    }

    const overall = stmtGetDailyTotals.all(dateKey).map((row) => ({
      deviceId: row.device_id,
      name: row.player_name,
      elo: Number(row.total_elo),
      timeSec: Number(row.total_time_sec),
      tier: row.tier,
    }));

    return { rounds, overall };
  }

  function recordTimeAttackRun({
    id,
    dateKey,
    weekKey,
    deviceId,
    playerName,
    solvedCount,
    score,
    avgSolveSec,
    playedAt,
  }) {
    const cleanName = sanitizeName(playerName);
    const normalizedName = cleanName.toLowerCase();
    const resolvedWeekKey = weekKey || getIsoWeekKey(dateKey);
    const runId =
      String(id || "") ||
      `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = Number(playedAt) || Date.now();
    const candidate = {
      solvedCount: Math.max(0, Math.round(Number(solvedCount))),
      score: Math.max(0, Math.round(Number(score))),
      avgSolveSec: avgSolveSec === null ? null : Number(avgSolveSec),
    };

    db.exec("BEGIN IMMEDIATE");
    try {
      const existing = stmtFindExistingTaDay.get(
        dateKey,
        String(deviceId),
        normalizedName
      );
      if (!existing) {
        stmtInsertTa.run(
          runId,
          dateKey,
          resolvedWeekKey,
          String(deviceId),
          cleanName,
          normalizedName,
          candidate.solvedCount,
          candidate.score,
          candidate.avgSolveSec,
          now
        );
      } else {
        const existingNorm = {
          solvedCount: Number(existing.solved_count),
          score: Number(existing.score),
          avgSolveSec:
            existing.avg_solve_sec === null
              ? null
              : Number(existing.avg_solve_sec),
        };
        if (isBetterTaRun(candidate, existingNorm)) {
          stmtUpdateTaById.run(
            cleanName,
            candidate.solvedCount,
            candidate.score,
            candidate.avgSolveSec,
            now,
            existing.id
          );
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return runId;
  }

  function getTimeAttackRuns(period, dateKey) {
    const rawRows =
      period === "daily"
        ? stmtGetTaDaily.all(dateKey)
        : period === "weekly"
        ? stmtGetTaWeekly.all(getIsoWeekKey(dateKey))
        : stmtGetTaAll.all();

    const bestByUserAndPc = new Map();
    for (const row of rawRows) {
      const mapped = {
        id: row.id,
        dateKey: row.date_key,
        weekKey: row.week_key,
        deviceId: row.device_id,
        playerName: row.player_name,
        solvedCount: Number(row.solved_count),
        score: Number(row.score),
        avgSolveSec:
          row.avg_solve_sec === null ? null : Number(row.avg_solve_sec),
        playedAt: Number(row.played_at),
      };
      const key = `${mapped.deviceId}::${mapped.playerName.trim().toLowerCase()}`;
      const prev = bestByUserAndPc.get(key);
      if (!prev || isBetterTaRun(mapped, prev)) {
        bestByUserAndPc.set(key, mapped);
      }
    }

    return Array.from(bestByUserAndPc.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
      if (a.avgSolveSec !== null && b.avgSolveSec !== null) {
        return a.avgSolveSec - b.avgSolveSec;
      }
      return a.playedAt - b.playedAt;
    });
  }

  function updatePlayerName({ deviceId, playerName, dateKey, lastTaRunId }) {
    const cleanName = sanitizeName(playerName);
    const normalizedName = cleanName.toLowerCase();
    const now = Date.now();

    db.exec("BEGIN IMMEDIATE");
    try {
      if (dateKey) {
        stmtRenameDailyRounds.run(cleanName, now, String(deviceId), dateKey);
        stmtRenameDailyTotals.run(cleanName, now, String(deviceId), dateKey);
      }

      if (lastTaRunId) {
        const target = stmtGetTaById.get(String(lastTaRunId));
        if (target && target.device_id === String(deviceId)) {
          const conflict = stmtFindExistingTaDay.get(
            target.date_key,
            String(deviceId),
            normalizedName
          );
          if (conflict && conflict.id !== target.id) {
            const targetRun = {
              solvedCount: Number(target.solved_count),
              score: Number(target.score),
              avgSolveSec:
                target.avg_solve_sec === null
                  ? null
                  : Number(target.avg_solve_sec),
            };
            const conflictRun = {
              solvedCount: Number(conflict.solved_count),
              score: Number(conflict.score),
              avgSolveSec:
                conflict.avg_solve_sec === null
                  ? null
                  : Number(conflict.avg_solve_sec),
            };
            if (isBetterTaRun(targetRun, conflictRun)) {
              stmtUpdateTaById.run(
                cleanName,
                targetRun.solvedCount,
                targetRun.score,
                targetRun.avgSolveSec,
                Number(target.played_at),
                conflict.id
              );
            }
            stmtDeleteTaById.run(target.id);
          } else {
            stmtReattributeTaById.run(cleanName, normalizedName, target.id);
          }
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  const ALLOWED_EVENTS = new Set([
    "page_view",
    "daily_start",
    "daily_skip",
    "daily_share",
    "time_attack_start",
    "time_attack_share",
    "rules_open",
    "leaderboard_open",
  ]);

  function recordAnalyticsEvent({ eventName, mode, dateKey, deviceId, meta }) {
    if (!ALLOWED_EVENTS.has(String(eventName))) return false;
    const serializedMeta =
      meta && typeof meta === "object"
        ? JSON.stringify(meta).slice(0, 512)
        : null;
    stmtInsertEvent.run(
      String(eventName),
      mode ? String(mode).slice(0, 24) : null,
      String(dateKey),
      String(deviceId).slice(0, 64),
      serializedMeta,
      Date.now()
    );
    return true;
  }

  function getStatsSummary(days = 14) {
    const limit = Math.max(1, Math.min(90, Number(days) || 14));
    const totalsRow = stmtStatsTotals.get() || {};
    const byDayMap = new Map();

    const ensureDay = (dateKey) => {
      if (!byDayMap.has(dateKey)) {
        byDayMap.set(dateKey, {
          dateKey,
          uniqueDevices: 0,
          pageViews: 0,
          dailyStarts: 0,
          dailyRoundsPlayed: 0,
          dailySkips: 0,
          dailyCompleted: 0,
          taStarts: 0,
          taRuns: 0,
          shares: 0,
        });
      }
      return byDayMap.get(dateKey);
    };

    for (const row of stmtStatsEventsByDay.all(limit)) {
      const entry = ensureDay(row.date_key);
      entry.uniqueDevices = Number(row.unique_devices) || 0;
      entry.pageViews = Number(row.page_views) || 0;
      entry.dailyStarts = Number(row.daily_starts) || 0;
      entry.taStarts = Number(row.ta_starts) || 0;
      entry.shares = Number(row.shares) || 0;
    }

    for (const row of stmtStatsDailyByDay.all(limit)) {
      const entry = ensureDay(row.date_key);
      entry.dailyRoundsPlayed = Number(row.rounds_played) || 0;
      entry.dailySkips = Number(row.skips) || 0;
      entry.dailyCompleted = Number(row.completed_days) || 0;
    }

    for (const row of stmtStatsTaByDay.all(limit)) {
      const entry = ensureDay(row.date_key);
      entry.taRuns = Number(row.runs) || 0;
    }

    const daily = Array.from(byDayMap.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, limit);

    return {
      totals: {
        uniqueDevices: Number(totalsRow.unique_devices) || 0,
        pageViews: Number(totalsRow.page_views) || 0,
        dailyRoundsPlayed: Number(totalsRow.daily_rounds) || 0,
        dailySkips: Number(totalsRow.daily_skips) || 0,
        dailyCompleted: Number(totalsRow.daily_completed) || 0,
        taRuns: Number(totalsRow.ta_runs) || 0,
        shares: Number(totalsRow.shares) || 0,
      },
      daily,
    };
  }

  return {
    recordDailyRound,
    getDailyLeaderboard,
    recordTimeAttackRun,
    getTimeAttackRuns,
    updatePlayerName,
    recordAnalyticsEvent,
    getStatsSummary,
    close: () => db.close(),
  };
}
