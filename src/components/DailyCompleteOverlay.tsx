import { RotateCcw, Zap } from "lucide-react";
import { useNextDailyCountdown } from "../hooks/useNextDailyCountdown";

interface DailyCompleteOverlayProps {
  dateKey: string;
  onPlayTimeAttack: () => void;
  onOpenSummary: () => void;
  onInspectBoard: () => void;
}

export function DailyCompleteOverlay({
  dateKey,
  onPlayTimeAttack,
  onOpenSummary,
  onInspectBoard,
}: DailyCompleteOverlayProps) {
  const { midnightReached, formatted } = useNextDailyCountdown(dateKey);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-[380px] rounded-lg border border-[#36322C] bg-[#1B1A16]/95 p-5 sm:p-6 text-center space-y-4 animate-board-fade-in">
        <div className="space-y-1">
          <div className="text-xs text-[#9C968B]">
            {midnightReached ? "Next Daily available" : "Next Daily in"}
          </div>
          <div className="tabular-nums text-3xl sm:text-4xl font-bold tracking-tight text-[#ECE8DF]">
            {formatted}
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            onClick={onPlayTimeAttack}
            className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-3.5 sm:py-4 px-5 text-base sm:text-lg transition cursor-pointer"
          >
            <Zap className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Play Time Attack</span>
          </button>

          {midnightReached && (
            <button
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium py-2 px-4 text-xs sm:text-sm transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load New Daily</span>
            </button>
          )}

          <div className="flex items-center justify-center gap-4 text-xs text-[#9C968B] pt-0.5">
            <button
              onClick={onOpenSummary}
              className="hover:text-[#ECE8DF] transition cursor-pointer"
            >
              View summary
            </button>
            <button
              onClick={onInspectBoard}
              className="hover:text-[#ECE8DF] transition cursor-pointer"
            >
              Inspect board
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
