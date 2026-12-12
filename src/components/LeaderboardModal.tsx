import type { DailyRoundConfig, DailyRoundResult, GameMode } from "../types/puzzle";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { Modal } from "./Modal";

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  initialMode: GameMode;
  dateKey: string;
  dailyRounds: DailyRoundConfig[];
  dailyResults: DailyRoundResult[];
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  taScoreKey?: number;
}

export function LeaderboardModal({
  open,
  onClose,
  initialMode,
  dateKey,
  dailyRounds,
  dailyResults,
  playerName,
  onPlayerNameChange,
  taScoreKey = 0,
}: LeaderboardModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Leaderboards" maxWidth="max-w-lg">
      <LeaderboardPanel
        mode={initialMode}
        dateKey={dateKey}
        dailyRounds={dailyRounds}
        dailyResults={dailyResults}
        playerName={playerName}
        onPlayerNameChange={onPlayerNameChange}
        taScoreKey={taScoreKey}
        allowModeSwitch
      />
    </Modal>
  );
}
