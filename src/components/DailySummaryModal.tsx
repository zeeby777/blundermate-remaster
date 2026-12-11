import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { DailyRoundConfig, DailyRoundResult } from "../types/puzzle";
import { SPEED_TIER_META } from "../engine/dailySelector";
import { DifficultyBadge } from "./DifficultyBadge";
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
}

function getEncouragingHeadline(totalPoints: number): string {
  if (totalPoints >= 850) return "Razor sharp";
  if (totalPoints >= 650) return "Strong run";
  if (totalPoints >= 400) return "Solid finish";
  return "All five solved";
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
}: DailySummaryModalProps) {
  const [copied, setCopied] = useState(false);
  const [animatedScore, setAnimatedScore] = useState(0);

  const totalPoints = results.reduce((acc, r) => acc + r.points, 0);
  const totalTime = results.reduce((acc, r) => acc + r.timeUsedSec, 0);

  useEffect(() => {
    if (!open) {
      setAnimatedScore(0);
      return;
    }

    let rafId = 0;
    const duration = 900;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedScore(Math.round(totalPoints * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, totalPoints]);

  function buildShareText() {
    const tiles = results
      .map((r) => SPEED_TIER_META[r.tier].tile)
      .join(" ");
    const lines = results.map(
      (r, i) =>
        `${SPEED_TIER_META[r.tier].tile} #${i + 1} · ${r.timeUsedSec.toFixed(1)}s · ${r.tier} (+${r.points})`
    );

    return [
      `Blundermate #${dailyNumber} · ${totalPoints.toLocaleString()} / 1,000`,
      tiles,
      "",
      ...lines,
      "",
      `Total time: ${totalTime.toFixed(1)}s · ${streak}d streak`,
    ].join("\n");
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

  const scorePct = Math.max(0, Math.min(100, (animatedScore / 1000) * 100));

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={`Daily #${dailyNumber} · ${dateKey}`}
      title={getEncouragingHeadline(totalPoints)}
    >
      {/* Animated Total Score Hero */}
      <div className="rounded border border-[#302D28] bg-[#161512] p-3.5 space-y-2.5">
        <div className="flex items-baseline justify-between">
          <div>
            <span className="font-mono-num text-3xl font-bold text-[#ECE8DF]">
              {animatedScore.toLocaleString()}
            </span>
            <span className="font-mono-num text-sm text-[#787268] ml-1.5">
              / 1,000 pts
            </span>
          </div>
          <div className="text-right font-mono-num text-xs text-[#9C968B]">
            <span>{totalTime.toFixed(1)}s</span>
            <span className="mx-1.5 text-[#5E5951]">·</span>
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
              title={`#${i + 1}: ${r.tier} (${r.timeUsedSec.toFixed(1)}s)`}
            >
              {SPEED_TIER_META[r.tier].tile}
            </span>
          ))}
        </div>
      </div>

      {/* Staggered Breakdown Rows */}
      <div className="divide-y divide-[#302D28] border border-[#302D28] rounded bg-[#161512]">
        {results.map((res, idx) => {
          const cfg = rounds[idx];
          const meta = SPEED_TIER_META[res.tier];
          return (
            <div
              key={res.puzzleId}
              className="animate-row-reveal flex items-center justify-between px-3 py-2 text-xs"
              style={{ animationDelay: `${idx * 105}ms` }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono-num text-[#787268] w-4">
                  #{idx + 1}
                </span>
                <span
                  className={`font-mono-num text-[11px] font-semibold w-16 ${meta.color}`}
                >
                  {res.tier}
                </span>
                <span className="font-mono-num text-[#9C968B]">
                  {res.timeUsedSec.toFixed(1)}s
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <DifficultyBadge
                  tier={cfg.puzzle.difficultyTier}
                  rating={cfg.puzzle.difficultyRating}
                />
                <span className={`font-mono-num font-semibold w-14 text-right ${meta.color}`}>
                  +{res.points}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleCopy}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#6D914E] hover:bg-[#7AA058] border-b-2 border-[#4B6634] text-white font-semibold py-2.5 text-xs sm:text-sm transition cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5" />
              Copied to clipboard
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Share result
            </>
          )}
        </button>
        <button
          onClick={() => {
            onClose();
            onSwitchToTimeAttack();
          }}
          className="flex-1 rounded border border-[#302D28] bg-[#2A2723] hover:bg-[#332F2A] text-[#ECE8DF] font-medium py-2 text-xs transition cursor-pointer"
        >
          Play Time Attack
        </button>
      </div>
    </Modal>
  );
}
