import { existsSync } from "node:fs";
import { openBlunderDb } from "../server/db.mjs";

const DB_PATH = process.env.BLUNDERMATE_DB_PATH || "data/blundermate.db";
const days = Number(process.argv[2] || 14);

if (!existsSync(DB_PATH)) {
  console.log(`No database found at ${DB_PATH}`);
  process.exit(0);
}

const db = openBlunderDb(DB_PATH);
const summary = db.getStatsSummary(days);
db.close();

console.log("\n=== Blundermate Totals ===");
console.log(
  `Devices: ${summary.totals.uniqueDevices} | Views: ${summary.totals.pageViews} | Daily rounds: ${summary.totals.dailyRoundsPlayed} (skips: ${summary.totals.dailySkips}) | Daily completed: ${summary.totals.dailyCompleted} | TA runs: ${summary.totals.taRuns} | Shares: ${summary.totals.shares}`
);

console.log("\n=== Last Days ===");
if (summary.daily.length === 0) {
  console.log("No activity recorded yet.");
} else {
  console.table(summary.daily);
}
