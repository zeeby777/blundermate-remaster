import { SPEED_TIER_META } from "../engine/dailySelector";
import { Modal } from "./Modal";

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

const TIERS = [
  SPEED_TIER_META.INSTANT,
  SPEED_TIER_META.SHARP,
  SPEED_TIER_META.CLEAN,
  SPEED_TIER_META.STEADY,
  SPEED_TIER_META.FOUND,
];

const TIER_CUTOFFS = ["≤3.5s", "≤8s", "≤16s", "≤30s", "30s+"];

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Rules" eyebrow="Blundermate">
      <div className="space-y-3.5 text-xs text-[#9C968B]">
        <div className="flex items-center justify-between border-b border-[#2D2A25] pb-3 text-sm text-[#ECE8DF]">
          <span>Goal</span>
          <span className="text-[#C8C2B6]">Allow Mate in 1 for Black</span>
        </div>

        <div className="space-y-1.5 border-b border-[#2D2A25] pb-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#ECE8DF] font-medium">Daily 5</span>
            <span className="font-mono-num text-[#ECE8DF]">1,000 max pts</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Tapers over 45s to floor</span>
            <span className="font-mono-num text-[#82B88C]">50 pts min</span>
          </div>
          <div className="flex items-center justify-between gap-1.5 pt-1">
            {TIERS.map((t, i) => (
              <div
                key={t.tier}
                className={`flex-1 rounded border ${t.border} ${t.bg} py-1 text-center`}
              >
                <div className={`font-mono-num text-[9px] font-bold ${t.color}`}>
                  {t.tier}
                </div>
                <div className="font-mono-num text-[9px] text-[#9C968B]">
                  {TIER_CUTOFFS[i]}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 border-b border-[#2D2A25] pb-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#ECE8DF] font-medium">
              Time Attack
            </span>
            <span className="font-mono-num text-[#ECE8DF]">45.0s start</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Solve reward</span>
            <span className="font-mono-num text-[#82B88C]">+4s / +6s / +8s / +10s</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Wrong move / Skip</span>
            <span className="font-mono-num">
              <span className="text-[#D94A3D]">-3s</span>
              <span className="text-[#5E5951] mx-1">/</span>
              <span className="text-[#DFB056]">-5s</span>
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span>Difficulty</span>
          <span className="font-mono-num">
            <span className="text-[#82B88C]">Easy</span>
            {" · "}
            <span className="text-[#DFB056]">Med</span>
            {" · "}
            <span className="text-[#E08253]">Hard</span>
            {" · "}
            <span className="text-[#D94A3D]">Diabolical</span>
          </span>
        </div>

        <button
          onClick={onClose}
          className="w-full rounded bg-[#6D914E] hover:bg-[#7AA058] border-b-2 border-[#4B6634] text-white font-semibold py-2.5 text-sm transition cursor-pointer"
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
