import { useEffect, useMemo, useState } from "react";
import { BarChart3, Check, Copy, Zap } from "lucide-react";
import type { DailyRoundConfig, DailyRoundResult } from "../types/puzzle";
import {
  formatElo,
  getDailyEloTitle,
  SPEED_TIER_META,
} from "../engine/dailySelector";
import { buildDailyOverallLeaderboard } from "../engine/leaderboard";
import { loadPlayerName } from "../engine/storage";
import { useNextDailyCountdown } from "../hooks/useNextDailyCountdown";
import { DifficultyBadge } from "./DifficultyBadge";
import { DistributionCurve } from "./DistributionCurve";
import { Modal } from "./Modal";

interface DailySummaryModalProps {
  open: boolean;
  dailyNumber: number;
  dateKey: string;
  rounds: DailyRoundConfig[];
  results: DailyRoundResult[];
  streak: number;
  onClose: () => void;
  onSwitchToTimeAttack: () => void;
  onOpenLeaderboard: () => void;
}

export function DailySummaryModal({
  open,
  dailyNumber,
  dateKey,
  rounds,
  results,
  streak,
  onClose,
  onSwitchToTimeAttack,
  onOpenLeaderboard,
}: DailySummaryModalProps) {
  const [copied, setCopied] = useState(false);
  const [animatedElo, setAnimatedElo] = useState(0);
  const { midnightReached, formatted: nextDailyFormatted } =
    useNextDailyCountdown(dateKey, open);

  const totalElo = results.reduce((acc, r) => acc + r.elo, 0);
  const totalTime = results.reduce((acc, r) => acc + r.timeUsedSec, 0);
  const eloTitle = getDailyEloTitle(totalElo);

  const overallLb = useMemo(
    () => buildDailyOverallLeaderboard(results, loadPlayerName()),
    [results]
  );

  useEffect(() => {
    if (!open) {
      setAnimatedElo(0);
      return;
    }

    let rafId = 0;
    const duration = 900;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedElo(Math.round(totalElo * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, totalElo]);

  function buildShareText() {
    const tiles = results
      .map((r) => (r.solved ? SPEED_TIER_META[r.tier].tile : "⬛"))
      .join(" ");
    const lines = results.map((r, i) =>
      r.solved
        ? `${SPEED_TIER_META[r.tier].tile} ${i + 1}. ${r.timeUsedSec.toFixed(1)}s · ${formatElo(r.elo)} Elo`
        : `⬛ ${i + 1}. Skipped · 0 Elo`
    );
    const rankLine =
      !overallLb.isEstimated && overallLb.rank !== null && overallLb.betterThanPct !== null
        ? `#${overallLb.rank} / ${overallLb.totalPlayers} · Better than ${overallLb.betterThanPct}%`
        : "";

    return [
      `Blundermate #${dailyNumber} · ${formatElo(totalElo)} / -2,800 Elo (${eloTitle.title})`,
      tiles,
      "",
      ...lines,
      "",
      rankLine,
      `${totalTime.toFixed(1)}s · ${streak}d streak`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  const scorePct = Math.max(
    0,
    Math.min(100, (Math.abs(animatedElo) / 2800) * 100)
  );

  return (
    <Modal open={open} onClose={onClose} title={`Daily #${dailyNumber}`}>
      <div className="space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <span className="tabular-nums text-3xl font-bold text-[#ECE8DF]">
                {formatElo(animatedElo)}
              </span>
              <span className="tabular-nums text-sm text-[#787268] ml-1.5">
                / -2,800 Elo
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-right tabular-nums text-xs text-[#9C968B]">
              <span className={`font-semibold ${eloTitle.color}`}>
                {eloTitle.title}
              </span>
              <span>{totalTime.toFixed(1)}s</span>
              <span>{streak}d streak</span>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[#2D2A25] overflow-hidden">
            <div
              className="h-full bg-[#6D914E] transition-[width] duration-75"
              style={{ width: `${scorePct}%` }}
            />
          </div>

          <div className="flex items-center justify-center gap-2 pt-0.5 text-base tracking-widest">
            {results.map((r, i) => (
              <span
                key={r.puzzleId}
                className="animate-row-reveal"
                style={{ animationDelay: `${i * 95}ms` }}
                title={
                  r.solved
                    ? `#${i + 1}: ${r.tier} (${r.timeUsedSec.toFixed(1)}s)`
                    : `#${i + 1}: Skipped`
                }
              >
                {r.solved ? SPEED_TIER_META[r.tier].tile : "⬛"}
              </span>
            ))}
          </div>
        </div>

        {overallLb.curve.length >= 2 && (
          <div className="border-t border-[#2D2A25] pt-3">
            <DistributionCurve data={overallLb} direction="score" height={84} />
          </div>
        )}

        <div className="divide-y divide-[#2D2A25] border-t border-b border-[#2D2A25]">
          {results.map((res, idx) => {
            const cfg = rounds[idx];
            const meta = SPEED_TIER_META[res.tier];
            return (
              <div
                key={res.puzzleId}
                className="animate-row-reveal flex items-center justify-between py-2 text-xs"
                style={{ animationDelay: `${idx * 105}ms` }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="tabular-nums text-[#787268] w-4">
                    #{idx + 1}
                  </span>
                  <span
                    className={`tabular-nums text-[11px] font-semibold w-16 ${
                      res.solved ? meta.color : "text-[#787268]"
                    }`}
                  >
                    {res.solved ? res.tier : "SKIP"}
                  </span>
                  <span className="tabular-nums text-[#9C968B]">
                    {res.timeUsedSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <DifficultyBadge
                    tier={cfg.puzzle.difficultyTier}
                    rating={cfg.puzzle.difficultyRating}
                  />
                  <span
                    className={`tabular-nums font-semibold w-14 text-right ${
                      res.solved ? meta.color : "text-[#787268]"
                    }`}
                  >
                    {res.solved ? formatElo(res.elo) : "0"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-xs text-[#9C968B]">
          <span>{midnightReached ? "Next Daily available" : "Next Daily in"}</span>
          <span className="tabular-nums font-semibold text-[#ECE8DF]">
            {nextDailyFormatted}
          </span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleCopy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-2.5 text-xs sm:text-sm transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Share
              </>
            )}
          </button>
          <button
            onClick={() => {
              onClose();
              onOpenLeaderboard();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium px-3 py-2 text-xs transition cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#9C968B]" />
            Ranks
          </button>
          <button
            onClick={() => {
              onClose();
              onSwitchToTimeAttack();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium px-3 py-2 text-xs transition cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[#DFB056]" />
            Time Attack
          </button>
        </div>
      </div>
    </Modal>
  );
}
