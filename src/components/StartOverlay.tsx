import { BookOpen, Calendar, Play, Zap } from "lucide-react";
import type { GameMode } from "../types/puzzle";

interface StartOverlayProps {
  mode: GameMode;
  dailyNumber: number;
  roundIdx: number;
  onStart: () => void;
  onSwitchMode: (mode: GameMode) => void;
  onOpenRules: () => void;
}

export function StartOverlay({
  mode,
  dailyNumber,
  roundIdx,
  onStart,
  onSwitchMode,
  onOpenRules,
}: StartOverlayProps) {
  const isDaily = mode === "daily";

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-[430px] max-h-full overflow-y-auto rounded-lg border border-[#36322C] bg-[#1B1A16]/96 p-5 sm:p-7 space-y-5">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#ECE8DF] leading-tight">
            Your goal is to <span className="text-[#D94A3D]">lose in 1</span>.
          </h1>
          <p className="text-sm sm:text-base text-[#C8C2B6] leading-relaxed">
            Play any legal move as <strong className="text-[#ECE8DF]">White</strong>{" "}
            that lets <strong className="text-[#ECE8DF]">Black</strong>{" "}
            checkmate you on the very next turn.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <button
            onClick={onStart}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-3 sm:py-3.5 px-5 text-sm sm:text-base transition cursor-pointer"
          >
            <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
            <span>
              {isDaily
                ? roundIdx === 0
                  ? `Play Daily #${dailyNumber}`
                  : `Start Round ${roundIdx + 1}`
                : "Start Time Attack"}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onSwitchMode(isDaily ? "time-attack" : "daily")}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium py-2 sm:py-2.5 px-3 text-xs sm:text-sm transition cursor-pointer"
            >
              {isDaily ? (
                <>
                  <Zap className="w-3.5 h-3.5 text-[#DFB056]" />
                  <span>Time Attack</span>
                </>
              ) : (
                <>
                  <Calendar className="w-3.5 h-3.5 text-[#82B88C]" />
                  <span>Daily 5</span>
                </>
              )}
            </button>

            <button
              onClick={onOpenRules}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-[#302D28] bg-[#24221E] hover:bg-[#2C2924] text-[#ECE8DF] font-medium py-2 sm:py-2.5 px-3 text-xs sm:text-sm transition cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#9C968B]" />
              <span>Rules</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
