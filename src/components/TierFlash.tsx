import type { SpeedTier } from "../types/puzzle";
import { SPEED_TIER_META } from "../engine/dailySelector";

export interface TierFlashData {
  id: number;
  tier: SpeedTier;
  headline: string; // e.g. "+214 pts" or "+8s"
  timeSec: number;
  moveSummary: string; // e.g. "gxf4?? → Qg1#"
}

interface TierFlashProps {
  flash: TierFlashData | null;
}

export function TierFlash({ flash }: TierFlashProps) {
  if (!flash) return null;
  const meta = SPEED_TIER_META[flash.tier];

  return (
    <div
      key={flash.id}
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4"
    >
      <div
        className={`animate-tier-flash rounded-md border ${meta.border} bg-[#161512]/94 px-6 py-4 sm:px-8 sm:py-5 text-center shadow-xl`}
      >
        <div
          className={`font-mono-num text-xs sm:text-sm font-bold tracking-[0.22em] uppercase ${meta.color}`}
        >
          {meta.tier}
        </div>
        <div className="font-mono-num text-3xl sm:text-4xl font-bold text-[#ECE8DF] mt-1">
          {flash.headline}
        </div>
        <div className="mt-1.5 flex items-center justify-center gap-2 text-xs sm:text-sm text-[#9C968B] font-mono-num">
          <span>{flash.timeSec.toFixed(1)}s</span>
          <span>·</span>
          <span className="text-[#ECE8DF]">{flash.moveSummary}</span>
        </div>
      </div>
    </div>
  );
}
