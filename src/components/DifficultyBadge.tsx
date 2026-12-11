import type { DifficultyTier } from "../types/puzzle";

interface DifficultyBadgeProps {
  tier: DifficultyTier;
  rating: number;
}

const TIER_COLORS: Record<DifficultyTier, string> = {
  Easy: "text-[#82B88C]",
  Medium: "text-[#DFB056]",
  Hard: "text-[#E08253]",
  Diabolical: "text-[#D94A3D]",
};

export function DifficultyBadge({ tier, rating }: DifficultyBadgeProps) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium shrink-0">
      <span className={TIER_COLORS[tier]}>{tier}</span>
      <span className="text-[#5E5951]">·</span>
      <span className="font-mono-num text-[#ECE8DF]">{rating}</span>
    </span>
  );
}
