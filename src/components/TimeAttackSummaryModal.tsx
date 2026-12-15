import { useMemo, useState } from "react";
import { BarChart3, Check, Copy, ExternalLink, RotateCcw } from "lucide-react";
import type { Puzzle, TimeAttackRecord } from "../types/puzzle";
import { formatUciAsSan } from "../engine/chessLogic";
import { trackEvent } from "../engine/api";
import { loadTimeAttackPeriodBest } from "../engine/storage";
import { DifficultyBadge } from "./DifficultyBadge";
import { Modal } from "./Modal";

interface TimeAttackSummaryModalProps {
  open: boolean;
  dateKey: string;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
  hardestSolved: Puzzle | null;
  missedPuzzle: Puzzle | null;
  record: TimeAttackRecord;
  onPlayAgain: () => void;
  onOpenLeaderboard: () => void;
  onClose: () => void;
}

export function TimeAttackSummaryModal({
  open,
  dateKey,
  solvedCount,
  score,
  avgSolveSec,
  hardestSolved,
  missedPuzzle,
  record,
  onPlayAgain,
  onOpenLeaderboard,
  onClose,
}: TimeAttackSummaryModalProps) {
  const [copied, setCopied] = useState(false);
  const isNewBest = solvedCount > 0 && solvedCount >= record.bestSolved;

  const periodBests = useMemo(() => {
    if (!open) return null;
    return {
      daily: loadTimeAttackPeriodBest("daily", dateKey),
      weekly: loadTimeAttackPeriodBest("weekly", dateKey),
      allTime: loadTimeAttackPeriodBest("all-time", dateKey),
    };
  }, [open, dateKey, score, solvedCount]);

  async function handleShare() {
    const text = [
      `Blundermate Time Attack · ${solvedCount} solved (${score.toLocaleString()} pts)`,
      avgSolveSec !== null ? `Avg solve: ${avgSolveSec.toFixed(1)}s` : "",
      hardestSolved
        ? `Hardest: ${hardestSolved.difficultyTier} (${hardestSolved.difficultyRating})`
        : "",
      "https://blundermate.zeeby.xyz",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      trackEvent("time_attack_share", { mode: "time-attack", dateKey });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isNewBest ? "New Personal Best" : "Time's up"}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 divide-x divide-[#2D2A25] text-center">
          <div className="py-1.5">
            <div className="tabular-nums text-2xl font-semibold text-[#ECE8DF]">
              {solvedCount}
            </div>
            <div className="text-[11px] text-[#9C968B]">Solved</div>
          </div>
          <div className="py-1.5">
            <div className="tabular-nums text-2xl font-semibold text-[#ECE8DF]">
              {score}
            </div>
            <div className="text-[11px] text-[#9C968B]">Score</div>
          </div>
          <div className="py-1.5">
            <div className="tabular-nums text-2xl font-semibold text-[#ECE8DF]">
              {avgSolveSec !== null ? `${avgSolveSec.toFixed(1)}s` : "-"}
            </div>
            <div className="text-[11px] text-[#9C968B]">Avg</div>
          </div>
        </div>

        {periodBests && (
          <div className="grid grid-cols-3 divide-x divide-[#2D2A25] border-t border-b border-[#2D2A25] py-2.5 text-center">
            {(
              [
                { label: "Daily Best", best: periodBests.daily },
                { label: "Weekly Best", best: periodBests.weekly },
                { label: "All-Time", best: periodBests.allTime },
              ] as const
            ).map(({ label, best }) => (
              <div key={label} className="px-1">
                <div className="text-[11px] text-[#787268]">{label}</div>
                <div className="tabular-nums text-xs font-semibold text-[#ECE8DF] mt-0.5">
                  {best ? best.score.toLocaleString() : "-"}
                </div>
                {best && (
                  <div className="tabular-nums text-[10px] text-[#82B88C]">
                    {best.solvedCount} solved
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#9C968B]">Personal best</span>
            <span className="tabular-nums text-[#ECE8DF]">
              {record.bestSolved} solved ({record.bestScore} pts)
            </span>
          </div>
          {hardestSolved && (
            <div className="flex items-center justify-between">
              <span className="text-[#9C968B]">Hardest solved</span>
              <DifficultyBadge
                tier={hardestSolved.difficultyTier}
                rating={hardestSolved.difficultyRating}
              />
            </div>
          )}
        </div>

        {missedPuzzle && (
          <div className="border-t border-[#2D2A25] pt-3 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#D94A3D] font-medium">Last position</span>
              <DifficultyBadge
                tier={missedPuzzle.difficultyTier}
                rating={missedPuzzle.difficultyRating}
              />
            </div>
            <div className="text-[#C8C2B6]">
              Solution:{" "}
              <span className="tabular-nums font-semibold text-[#ECE8DF]">
                {formatUciAsSan(missedPuzzle.fen, missedPuzzle.bestHintMove)}??
              </span>{" "}
              <span className="text-[#9C968B]">({missedPuzzle.mechanism})</span>
            </div>
            {missedPuzzle.link && (
              <a
                href={missedPuzzle.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#9C968B] hover:text-[#ECE8DF] transition"
              >
                Lichess game <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-2.5 text-sm transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Play again (45s)
          </button>
          <button
            onClick={handleShare}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium px-3.5 py-2.5 text-xs transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#82B88C]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#9C968B]" />
                Share
              </>
            )}
          </button>
          <button
            onClick={() => {
              onClose();
              onOpenLeaderboard();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium px-3.5 py-2.5 text-xs transition cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-[#9C968B]" />
            Ranks
          </button>
        </div>
      </div>
    </Modal>
  );
}
