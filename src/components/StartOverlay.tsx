import { BookOpen, Calendar, Play, Zap } from "lucide-react";
import type { GameMode } from "../types/puzzle";
import { SPEED_TIER_META } from "../engine/dailySelector";
import { BrandMark } from "./BrandMark";

interface StartOverlayProps {
  mode: GameMode;
  dailyNumber: number;
  roundIdx: number;
  onStart: () => void;
  onSwitchMode: (mode: GameMode) => void;
  onOpenRules: () => void;
}

const TIER_PREVIEW: Array<{ label: string; cutoff: string; color: string }> = [
  { label: "INSTANT", cutoff: "≤3.5s", color: SPEED_TIER_META.INSTANT.color },
  { label: "SHARP", cutoff: "≤8s", color: SPEED_TIER_META.SHARP.color },
  { label: "CLEAN", cutoff: "≤16s", color: SPEED_TIER_META.CLEAN.color },
  { label: "STEADY", cutoff: "≤30s", color: SPEED_TIER_META.STEADY.color },
  { label: "FOUND", cutoff: "30s+", color: SPEED_TIER_META.FOUND.color },
];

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
    <div className="absolute inset-0 z-20 flex items-center justify-center p-2.5 sm:p-6">
      <div className="w-full max-w-[450px] max-h-full overflow-y-auto rounded-lg border border-[#36322C] bg-[#1B1A16]/96 p-4 sm:p-6 space-y-3.5 sm:space-y-4 shadow-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] sm:text-xs font-mono-num uppercase tracking-wider text-[#9C968B]">
            <BrandMark />
            <span>
              {isDaily
                ? `Daily #${dailyNumber} · ${roundIdx + 1}/5`
                : "Time Attack"}
            </span>
          </div>
          <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-[#ECE8DF]">
            Blunder Mate in 1
          </h1>
          <p className="text-xs sm:text-sm text-[#9C968B]">
            Play any move as White that lets Black mate you next turn.
          </p>
        </div>

        {isDaily ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 divide-x divide-[#2D2A25] rounded border border-[#2D2A25] bg-[#161512]">
              <div className="p-2 sm:p-2.5 text-center">
                <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#ECE8DF]">
                  5 Boards
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#787268]">
                  Easy → Hard
                </div>
              </div>
              <div className="p-2 sm:p-2.5 text-center">
                <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#ECE8DF]">
                  1,000 Pts
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#787268]">
                  50 min at 45s
                </div>
              </div>
              <div className="p-2 sm:p-2.5 text-center">
                <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#82B88C]">
                  No Clockout
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#787268]">
                  Speed bonus
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center justify-between rounded border border-[#2D2A25] bg-[#161512] px-3 py-1.5">
              {TIER_PREVIEW.map((t) => (
                <div key={t.label} className="text-center">
                  <div
                    className={`font-mono-num text-[10px] font-bold tracking-wider ${t.color}`}
                  >
                    {t.label}
                  </div>
                  <div className="font-mono-num text-[10px] text-[#787268]">
                    {t.cutoff}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 divide-x divide-[#2D2A25] rounded border border-[#2D2A25] bg-[#161512]">
            <div className="p-2 sm:p-2.5 text-center">
              <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#ECE8DF]">
                45.0s
              </div>
              <div className="text-[10px] sm:text-[11px] text-[#787268]">
                Start
              </div>
            </div>
            <div className="p-2 sm:p-2.5 text-center">
              <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#82B88C]">
                +4..10s
              </div>
              <div className="text-[10px] sm:text-[11px] text-[#787268]">
                Solve
              </div>
            </div>
            <div className="p-2 sm:p-2.5 text-center">
              <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#D94A3D]">
                -3s / -5s
              </div>
              <div className="text-[10px] sm:text-[11px] text-[#787268]">
                Miss / Skip
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2 pt-0.5">
          <button
            onClick={onStart}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded bg-[#6D914E] hover:bg-[#7AA058] border-b-2 border-[#4B6634] active:border-b-0 active:translate-y-[1px] text-white font-semibold py-2.5 sm:py-3.5 px-5 text-sm sm:text-base transition cursor-pointer"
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
