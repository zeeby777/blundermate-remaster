import {
  DAILY_MIN_ELO_PER_GAME,
  DAILY_TAPER_END_SEC,
  DAILY_TOTAL_ELO,
  DAILY_WRONG_PENALTY_ELO,
  ELO_TITLES,
  formatElo,
  SPEED_TIER_META,
} from "../engine/dailySelector";
import {
  TA_SKIP_COST_SEC,
  TA_WRONG_PENALTY_SEC,
  TIME_ATTACK_START_SEC,
} from "../hooks/useBlunderGame";
import { Modal } from "./Modal";

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

const ROUND_TIERS = [
  { meta: SPEED_TIER_META.INSTANT, label: "Instant", cutoff: "≤ 3.5s" },
  { meta: SPEED_TIER_META.SHARP, label: "Sharp", cutoff: "≤ 8s" },
  { meta: SPEED_TIER_META.CLEAN, label: "Clean", cutoff: "≤ 16s" },
  { meta: SPEED_TIER_META.STEADY, label: "Steady", cutoff: "≤ 30s" },
  { meta: SPEED_TIER_META.FOUND, label: "Found", cutoff: "> 30s" },
];

const DISPLAY_TITLES = ELO_TITLES.filter((t) => t.minAbsElo >= 1500);

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Rules">
      <div className="divide-y divide-[#2D2A25] text-sm text-[#C8C2B6]">
        <section className="pb-4">
          <p className="leading-relaxed">
            You always move as <strong className="text-[#ECE8DF]">White</strong>.
            Find any legal move that lets{" "}
            <strong className="text-[#ECE8DF]">Black</strong> checkmate you on the
            very next turn.
          </p>
        </section>

        <section className="py-4 space-y-3">
          <h3 className="font-semibold text-[#ECE8DF]">Daily</h3>
          <p className="text-xs sm:text-sm leading-relaxed">
            Five puzzles a day, ordered from easiest to hardest. Your score is
            measured in negative Elo, down to{" "}
            <span className="tabular-nums text-[#ECE8DF]">
              {formatElo(DAILY_TOTAL_ELO)}
            </span>{" "}
            for instant perfection. Harder puzzles give more negative Elo,
            tapering over{" "}
            <span className="tabular-nums">{DAILY_TAPER_END_SEC}</span> seconds to
            a <span className="tabular-nums">{DAILY_MIN_ELO_PER_GAME}</span>{" "}
            floor per game with no game over. Wrong moves add{" "}
            <span className="tabular-nums text-[#60A5FA]">
              {formatElo(DAILY_WRONG_PENALTY_ELO)} Elo
            </span>
            .
          </p>

          <div className="grid grid-cols-5 gap-2 pt-1 text-center text-xs">
            {ROUND_TIERS.map(({ meta, label, cutoff }) => (
              <div key={meta.tier}>
                <div className={`font-medium ${meta.color}`}>{label}</div>
                <div className="tabular-nums text-[11px] text-[#9C968B]">
                  {cutoff}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 pt-1 text-xs">
            {DISPLAY_TITLES.map((t) => (
              <div
                key={t.title}
                className="flex items-center justify-between gap-2"
              >
                <span className={`font-medium ${t.color}`}>{t.title}</span>
                <span className="tabular-nums text-[#9C968B]">
                  {formatElo(-t.minAbsElo)}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="pt-4 space-y-1.5">
          <h3 className="font-semibold text-[#ECE8DF]">Time Attack</h3>
          <p className="text-xs sm:text-sm leading-relaxed">
            You start with{" "}
            <span className="tabular-nums text-[#ECE8DF]">
              {TIME_ATTACK_START_SEC} seconds
            </span>
            . Solving a puzzle adds 4 to 12 seconds depending on difficulty;
            wrong moves cost{" "}
            <span className="tabular-nums text-[#D94A3D]">
              {TA_WRONG_PENALTY_SEC}s
            </span>
            , and skipping costs{" "}
            <span className="tabular-nums text-[#DFB056]">
              {TA_SKIP_COST_SEC}s
            </span>
            .
          </p>
        </section>
      </div>
    </Modal>
  );
}
