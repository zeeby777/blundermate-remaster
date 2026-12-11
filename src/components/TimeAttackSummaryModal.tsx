import { ExternalLink, RotateCcw } from "lucide-react";
import type { Puzzle, TimeAttackRecord } from "../types/puzzle";
import { formatUciAsSan } from "../engine/chessLogic";
import { DifficultyBadge } from "./DifficultyBadge";
import { Modal } from "./Modal";

interface TimeAttackSummaryModalProps {
  open: boolean;
  solvedCount: number;
  score: number;
  avgSolveSec: number | null;
  hardestSolved: Puzzle | null;
  missedPuzzle: Puzzle | null;
  record: TimeAttackRecord;
  onPlayAgain: () => void;
  onClose: () => void;
}

export function TimeAttackSummaryModal({
  open,
  solvedCount,
  score,
  avgSolveSec,
  hardestSolved,
  missedPuzzle,
  record,
  onPlayAgain,
  onClose,
}: TimeAttackSummaryModalProps) {
  const isNewBest = solvedCount > 0 && solvedCount >= record.bestSolved;

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={isNewBest ? "Time Attack · New Personal Best" : "Time Attack"}
      title="Time expired"
    >
      <div className="grid grid-cols-3 divide-x divide-[#302D28] border border-[#302D28] rounded bg-[#161512]">
        <div className="py-2.5 text-center">
          <div className="font-mono-num text-xl font-semibold text-[#ECE8DF]">
            {solvedCount}
          </div>
          <div className="text-[11px] text-[#9C968B]">Solved</div>
        </div>
        <div className="py-2.5 text-center">
          <div className="font-mono-num text-xl font-semibold text-[#ECE8DF]">
            {score}
          </div>
          <div className="text-[11px] text-[#9C968B]">Score</div>
        </div>
        <div className="py-2.5 text-center">
          <div className="font-mono-num text-xl font-semibold text-[#ECE8DF]">
            {avgSolveSec !== null ? `${avgSolveSec.toFixed(1)}s` : "—"}
          </div>
          <div className="text-[11px] text-[#9C968B]">Avg</div>
        </div>
      </div>

      <div className="space-y-1.5 text-xs border border-[#302D28] rounded bg-[#161512] p-3">
        <div className="flex items-center justify-between">
          <span className="text-[#9C968B]">Personal best</span>
          <span className="font-mono-num text-[#ECE8DF]">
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
        <div className="rounded border border-[#D94A3D]/40 bg-[#D94A3D]/10 p-3 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#ECE8DF] font-medium">Missed position</span>
            <DifficultyBadge
              tier={missedPuzzle.difficultyTier}
              rating={missedPuzzle.difficultyRating}
            />
          </div>
          <div className="text-[#C8C2B6]">
            Solution:{" "}
            <span className="font-mono-num font-semibold text-[#ECE8DF]">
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

      <button
        onClick={onPlayAgain}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-[#6D914E] hover:bg-[#7AA058] border-b-2 border-[#4B6634] text-white font-semibold py-2.5 text-sm transition cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" />
        Play again (45s)
      </button>
    </Modal>
  );
}
