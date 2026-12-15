import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BarChart3, Check, Copy, Zap } from "lucide-react";
import type { DailyRoundConfig, DailyRoundResult } from "../types/puzzle";
import {
  DAILY_TOTAL_ELO,
  ELO_TITLES,
  formatElo,
  getDailyEloTitle,
  SPEED_TIER_META,
} from "../engine/dailySelector";
import {
  fetchDailyLeaderboard,
  trackEvent,
  type RemoteDailyTotalEntry,
} from "../engine/api";
import { buildDailyOverallLeaderboard } from "../engine/leaderboard";
import { getDeviceId, loadPlayerName } from "../engine/storage";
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

const BAR_TITLE_SHORT: Record<string, string> = {
  Sandbagger: "Sandbagger",
  Matchfixer: "Matchfixer",
  "Anti-NM": "NM",
  "Anti-FM": "FM",
  "Anti-IM": "IM",
  "Anti-GM": "GM",
  "Super Anti-GM": "Super GM",
};

const BAR_TITLES = [...ELO_TITLES]
  .filter((t) => t.minAbsElo > 0 && t.minAbsElo < 2800)
  .reverse()
  .map((t, idx) => ({
    ...t,
    shortLabel: BAR_TITLE_SHORT[t.title] ?? t.title,
    pct: (t.minAbsElo / Math.abs(DAILY_TOTAL_ELO)) * 100,
    row: idx % 3, // 3 staggered rows so clustered right-side titles never overlap even on narrow mobile
  }));

const TITLE_CONFETTI = [
  { tx: -128, ty: -46, rot: -165, delay: 0, color: "#E8C547", w: 6, h: 4 },
  { tx: -98, ty: -62, rot: 120, delay: 30, color: "#82B88C", w: 5, h: 5 },
  { tx: -66, ty: -54, rot: -95, delay: 50, color: "#7DB4D8", w: 7, h: 4 },
  { tx: -34, ty: -68, rot: 140, delay: 20, color: "#E08253", w: 5, h: 4 },
  { tx: 0, ty: -72, rot: -180, delay: 40, color: "#E8C547", w: 6, h: 5 },
  { tx: 38, ty: -64, rot: 155, delay: 15, color: "#A895D6", w: 6, h: 4 },
  { tx: 72, ty: -56, rot: -120, delay: 55, color: "#82B88C", w: 5, h: 5 },
  { tx: 104, ty: -58, rot: 175, delay: 25, color: "#7DB4D8", w: 7, h: 4 },
  { tx: 132, ty: -40, rot: -140, delay: 45, color: "#E08253", w: 5, h: 4 },
  { tx: -136, ty: 8, rot: 130, delay: 60, color: "#A895D6", w: 6, h: 4 },
  { tx: -112, ty: 36, rot: -110, delay: 75, color: "#7DB4D8", w: 5, h: 5 },
  { tx: -76, ty: 44, rot: 160, delay: 35, color: "#E8C547", w: 6, h: 4 },
  { tx: -40, ty: 48, rot: -150, delay: 80, color: "#82B88C", w: 5, h: 4 },
  { tx: 42, ty: 46, rot: 115, delay: 65, color: "#E08253", w: 6, h: 4 },
  { tx: 82, ty: 42, rot: -170, delay: 30, color: "#A895D6", w: 5, h: 5 },
  { tx: 116, ty: 34, rot: 145, delay: 70, color: "#E8C547", w: 6, h: 4 },
  { tx: 138, ty: 6, rot: -125, delay: 50, color: "#82B88C", w: 5, h: 4 },
  { tx: -18, ty: -48, rot: 95, delay: 90, color: "#ECE8DF", w: 4, h: 4 },
];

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
  const [showConfetti, setShowConfetti] = useState(false);
  const [remoteOverall, setRemoteOverall] = useState<RemoteDailyTotalEntry[]>(
    []
  );
  const { midnightReached, formatted: nextDailyFormatted } =
    useNextDailyCountdown(dateKey, open);

  const totalElo = results.reduce((acc, r) => acc + r.elo, 0);
  const totalTime = results.reduce((acc, r) => acc + r.timeUsedSec, 0);
  const eloTitle = getDailyEloTitle(totalElo);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchDailyLeaderboard(dateKey).then((data) => {
      if (!cancelled && data) setRemoteOverall(data.overall);
    });
    return () => {
      cancelled = true;
    };
  }, [open, dateKey, results.length]);

  const overallLb = useMemo(
    () =>
      buildDailyOverallLeaderboard(
        results,
        loadPlayerName(),
        remoteOverall,
        getDeviceId()
      ),
    [results, remoteOverall]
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

  const hasEarnedTitle = totalElo <= -900;

  useEffect(() => {
    if (!open || !hasEarnedTitle) {
      setShowConfetti(false);
      return;
    }
    const startTimer = window.setTimeout(() => setShowConfetti(true), 220);
    const endTimer = window.setTimeout(() => setShowConfetti(false), 1450);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
    };
  }, [open, hasEarnedTitle]);

  function buildShareText() {
    const tiles = results
      .map((r) => (r.solved ? SPEED_TIER_META[r.tier].tile : "⬛"))
      .join(" ");
    const lines = results.map((r, i) =>
      r.solved
        ? `${SPEED_TIER_META[r.tier].tile} ${i + 1}. ${r.timeUsedSec.toFixed(1)}s · ${formatElo(r.elo)} Elo`
        : `⬛ ${i + 1}. Skipped · ${formatElo(r.elo)} Elo`
    );
    const rankLine =
      !overallLb.isEstimated && overallLb.rank !== null && overallLb.betterThanPct !== null
        ? `#${overallLb.rank} / ${overallLb.totalPlayers} · Better than ${overallLb.betterThanPct}%`
        : "";

    return [
      `Blundermate #${dailyNumber} · ${formatElo(totalElo)} / ${formatElo(DAILY_TOTAL_ELO)} Elo${
        hasEarnedTitle ? ` (${eloTitle.title})` : ""
      }`,
      tiles,
      "",
      ...lines,
      "",
      rankLine,
      `${totalTime.toFixed(1)}s · ${streak}d streak`,
      "https://blundermate.zeeby.xyz",
    ]
      .filter(Boolean)
      .join("\n");
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      trackEvent("daily_share", { mode: "daily", dateKey });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  const scorePct = Math.max(
    0,
    Math.min(
      100,
      animatedElo < 0 ? (Math.abs(animatedElo) / Math.abs(DAILY_TOTAL_ELO)) * 100 : 0
    )
  );

  return (
    <Modal open={open} onClose={onClose} title={`Daily #${dailyNumber}`}>
      <div className="space-y-4">
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span className="tabular-nums text-3xl font-bold text-[#ECE8DF]">
                  {formatElo(animatedElo)}
                </span>
                <span className="tabular-nums text-sm text-[#787268] ml-1.5">
                  / {formatElo(DAILY_TOTAL_ELO)} Elo
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-right tabular-nums text-xs text-[#9C968B]">
                <span>{totalTime.toFixed(1)}s</span>
                <span>{streak}d streak</span>
              </div>
            </div>

            <div className="pt-1">
              <div
                className="relative h-11 select-none"
                aria-label="Elo title thresholds"
              >
                {BAR_TITLES.map((t) => {
                  const unlocked =
                    animatedElo < 0 && Math.abs(animatedElo) >= t.minAbsElo;
                  const labelTop = t.row === 0 ? 0 : t.row === 1 ? 13 : 26;
                  const stemTop = labelTop + 10;
                  const stemHeight = 39 - stemTop;
                  return (
                    <div
                      key={t.title}
                      className={`absolute inset-y-0 transition-opacity duration-200 ${
                        unlocked ? "opacity-100" : "opacity-45"
                      }`}
                      style={{ left: `${t.pct}%` }}
                      title={`${t.title} (${formatElo(-t.minAbsElo)} Elo)`}
                    >
                      <span
                        className={`absolute left-0 -translate-x-1/2 text-center whitespace-nowrap text-[9px] font-semibold leading-none ${
                          unlocked ? "text-[#6D914E]" : "text-[#9C968B]"
                        }`}
                        style={{ top: `${labelTop}px` }}
                      >
                        {t.shortLabel}
                      </span>
                      <span
                        className={`absolute left-0 -translate-x-1/2 w-px ${
                          unlocked ? "bg-[#6D914E]" : "bg-[#5E5951]"
                        }`}
                        style={{
                          top: `${stemTop}px`,
                          height: `${stemHeight}px`,
                        }}
                      />
                      <svg
                        viewBox="0 0 8 5"
                        className={`absolute left-0 bottom-0 -translate-x-1/2 w-2 h-[5px] ${
                          unlocked ? "text-[#6D914E]" : "text-[#5E5951]"
                        }`}
                        aria-hidden="true"
                      >
                        <polygon points="0,0 8,0 4,5" fill="currentColor" />
                      </svg>
                    </div>
                  );
                })}
              </div>

              <div className="relative h-2 w-full rounded-full bg-[#2D2A25] overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#6D914E] transition-[width] duration-75"
                  style={{ width: `${scorePct}%` }}
                />
                {BAR_TITLES.filter((t) => t.pct < 100).map((t) => (
                  <span
                    key={t.title}
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px bg-[#1B1A16]/75"
                    style={{ left: `${t.pct}%` }}
                  />
                ))}
              </div>
            </div>
          </div>

          {hasEarnedTitle && (
            <div className="relative">
              {showConfetti && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-visible"
                >
                  {TITLE_CONFETTI.map((p, idx) => (
                    <span
                      key={idx}
                      className="animate-title-confetti absolute left-1/2 top-1/2 rounded-[1px]"
                      style={
                        {
                          width: `${p.w}px`,
                          height: `${p.h}px`,
                          backgroundColor: p.color,
                          animationDelay: `${p.delay}ms`,
                          "--tx": `${p.tx}px`,
                          "--ty": `${p.ty}px`,
                          "--rot": `${p.rot}deg`,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
              )}
              <div
                className={`rounded border ${eloTitle.border} ${eloTitle.bg} px-4 py-2.5 text-center`}
              >
                <div className="text-[11px] text-[#9C968B]">Your Title</div>
                <div
                  className={`text-lg sm:text-xl font-bold leading-tight mt-0.5 ${eloTitle.color}`}
                >
                  {eloTitle.title}
                </div>
              </div>
            </div>
          )}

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
                    {formatElo(res.elo)}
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
