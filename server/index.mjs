import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { openBlunderDb } from "./db.mjs";
import { getDailyRoundsPayload, pickTimeAttackBatch } from "./puzzles.mjs";
import { containsProfanity } from "../shared/profanity.mjs";

const PORT = Number(process.env.PORT || 3001);
const DB_PATH = process.env.BLUNDERMATE_DB_PATH || "data/blundermate.db";
const STATS_TOKEN = (process.env.BLUNDERMATE_STATS_TOKEN || "").trim();
const DIST_DIR = resolve("dist");
const MAX_BODY_BYTES = 32 * 1024;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_PERIODS = new Set(["daily", "weekly", "all-time"]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const db = openBlunderDb(DB_PATH);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        rejectBody(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch {
        rejectBody(new Error("Invalid JSON"));
      }
    });
    req.on("error", rejectBody);
  });
}

function serveStatic(res, pathname) {
  if (!existsSync(join(DIST_DIR, "index.html"))) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const safePath = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const candidate = join(DIST_DIR, safePath === "/" ? "index.html" : safePath);

  let targetFile = candidate;
  if (
    !targetFile.startsWith(DIST_DIR) ||
    !existsSync(targetFile) ||
    statSync(targetFile).isDirectory()
  ) {
    targetFile = join(DIST_DIR, "index.html");
  }

  const ext = extname(targetFile);
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const cacheControl = targetFile.includes(`${join("dist", "assets")}`)
    ? "public, max-age=31536000, immutable"
    : "no-cache";

  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
  });
  res.end(readFileSync(targetFile));
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const { pathname, searchParams } = url;

    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/api/daily-puzzles/")) {
      const dateKey = pathname.slice("/api/daily-puzzles/".length);
      if (!DATE_KEY_RE.test(dateKey)) {
        sendJson(res, 400, { error: "Invalid dateKey" });
        return;
      }
      sendJson(res, 200, getDailyRoundsPayload(dateKey));
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/api/daily/")) {
      const dateKey = pathname.slice("/api/daily/".length);
      if (!DATE_KEY_RE.test(dateKey)) {
        sendJson(res, 400, { error: "Invalid dateKey" });
        return;
      }
      sendJson(res, 200, db.getDailyLeaderboard(dateKey));
      return;
    }

    if (req.method === "POST" && pathname === "/api/daily/round") {
      const body = await readJsonBody(req);
      if (
        !DATE_KEY_RE.test(String(body.dateKey || "")) ||
        typeof body.roundIndex !== "number" ||
        body.roundIndex < 0 ||
        body.roundIndex > 4 ||
        !body.puzzleId ||
        !body.deviceId ||
        typeof body.elo !== "number" ||
        typeof body.timeUsedSec !== "number"
      ) {
        sendJson(res, 400, { error: "Invalid daily round payload" });
        return;
      }
      db.recordDailyRound(body);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && pathname === "/api/time-attack/batch") {
      const body = await readJsonBody(req);
      const solvedCount = Math.max(0, Number(body.solvedCount) || 0);
      const excludeIds = Array.isArray(body.excludeIds)
        ? body.excludeIds.map(String)
        : [];
      const limit = Math.max(1, Math.min(16, Number(body.limit) || 8));
      const puzzles = pickTimeAttackBatch(solvedCount, excludeIds, limit);
      sendJson(res, 200, { puzzles });
      return;
    }

    if (req.method === "GET" && pathname === "/api/time-attack") {
      const period = searchParams.get("period") || "daily";
      const dateKey = searchParams.get("dateKey") || "";
      if (!VALID_PERIODS.has(period) || !DATE_KEY_RE.test(dateKey)) {
        sendJson(res, 400, { error: "Invalid period or dateKey" });
        return;
      }
      sendJson(res, 200, { runs: db.getTimeAttackRuns(period, dateKey) });
      return;
    }

    if (req.method === "POST" && pathname === "/api/time-attack") {
      const body = await readJsonBody(req);
      if (
        !DATE_KEY_RE.test(String(body.dateKey || "")) ||
        !body.deviceId ||
        typeof body.score !== "number" ||
        typeof body.solvedCount !== "number"
      ) {
        sendJson(res, 400, { error: "Invalid time-attack payload" });
        return;
      }
      const id = db.recordTimeAttackRun(body);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (req.method === "PATCH" && pathname === "/api/player-name") {
      const body = await readJsonBody(req);
      if (!body.deviceId || !body.playerName) {
        sendJson(res, 400, { error: "Invalid player name payload" });
        return;
      }
      if (containsProfanity(body.playerName)) {
        sendJson(res, 400, { error: "Disallowed player name" });
        return;
      }
      db.updatePlayerName(body);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && pathname === "/api/event") {
      const body = await readJsonBody(req);
      if (
        !body.eventName ||
        !DATE_KEY_RE.test(String(body.dateKey || "")) ||
        !body.deviceId
      ) {
        sendJson(res, 400, { error: "Invalid event payload" });
        return;
      }
      const recorded = db.recordAnalyticsEvent(body);
      sendJson(res, recorded ? 200 : 400, { ok: recorded });
      return;
    }

    if (req.method === "GET" && pathname === "/api/stats") {
      if (!STATS_TOKEN) {
        sendJson(res, 404, { error: "Unknown endpoint" });
        return;
      }
      const authHeader = req.headers.authorization || "";
      const tokenParam = searchParams.get("token") || "";
      const provided = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : tokenParam;
      if (provided !== STATS_TOKEN) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
      const days = Number(searchParams.get("days") || 14);
      sendJson(res, 200, db.getStatsSummary(days));
      return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { error: "Unknown endpoint" });
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(res, pathname);
      return;
    }

    res.writeHead(405);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    const status =
      message === "Invalid JSON" || message === "Body too large" ? 400 : 500;
    sendJson(res, status, { error: message });
  }
});

server.listen(PORT, () => {
  console.log(`Blundermate server listening on http://localhost:${PORT}`);
});
