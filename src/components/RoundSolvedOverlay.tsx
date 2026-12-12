import { ArrowRight, Trophy } from "lucide-react";
import type { DailyRoundResult } from "../types/puzzle";
import { formatElo, SPEED_TIER_META } from "../engine/dailySelector";

interface RoundSolvedOverlayProps {
  result: DailyRoundResult;
  roundIdx: number;
  dailyCompleted: boolean;
  onContinue: () => void;
  onOpenSummary: () => void;
  onInspectBoard: () => void;
}

export function RoundSolvedOverlay({
  result,
  roundIdx,
  dailyCompleted,
  onContinue,
  onOpenSummary,
  onInspectBoard,
}: RoundSolvedOverlayProps) {
  const tierMeta = SPEED_TIER_META[result.tier];
  const hasNext = !dailyCompleted && roundIdx < 4;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-[360px] rounded-lg border border-[#36322C] bg-[#1B1A16]/95 p-5 sm:p-6 text-center space-y-4 animate-board-fade-in">
        <div className="space-y-1">
          <div
            className={`text-xs sm:text-sm font-bold tracking-wider uppercase ${
              result.solved ? tierMeta.color : "text-[#787268]"
            }`}
          >
            {result.solved ? tierMeta.tier : "SKIPPED"}
          </div>
          <div className="tabular-nums text-3xl sm:text-4xl font-bold text-[#ECE8DF]">
            {result.solved ? `${formatElo(result.elo)} Elo` : "0 Elo"}
          </div>
          <div className="flex items-center justify-center gap-2.5 text-xs sm:text-sm text-[#9C968B] tabular-nums">
            <span>{result.timeUsedSec.toFixed(1)}s</span>
            {result.solved && result.playedMoveSan && result.mateMoveSan && (
              <span className="text-[#ECE8DF]">
                {result.playedMoveSan}?? → {result.mateMoveSan}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <button
            onClick={hasNext ? onContinue : onOpenSummary}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-3.5 sm:py-4 px-6 text-base sm:text-lg transition cursor-pointer"
          >
            {hasNext ? (
              <>
                <span>Continue</span>
                <ArrowRight className="w-5 h-5" />
              </>
            ) : (
              <>
                <Trophy className="w-5 h-5" />
                <span>View Summary</span>
              </>
            )}
          </button>

          <button
            onClick={onInspectBoard}
            className="text-xs text-[#9C968B] hover:text-[#ECE8DF] transition cursor-pointer"
          >
            Inspect board
          </button>
        </div>
      </div>
    </div>
  );
}
