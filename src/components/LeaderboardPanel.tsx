import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { containsProfanity } from "../../shared/profanity.mjs";
import type {
  DailyRoundConfig,
  DailyRoundResult,
  GameMode,
  TimeAttackPeriod,
} from "../types/puzzle";
import { formatElo, SPEED_TIER_META } from "../engine/dailySelector";
import {
  fetchDailyLeaderboard,
  fetchTimeAttackRunsApi,
  type RemoteDailyLeaderboard,
} from "../engine/api";
import {
  buildDailyOverallLeaderboard,
  buildPuzzleLeaderboard,
  buildTimeAttackLeaderboard,
  selectLeaderboardWindow,
} from "../engine/leaderboard";
import {
  getDeviceId,
  loadTimeAttackRunsForPeriod,
  savePlayerName,
  type StoredTimeAttackRun,
} from "../engine/storage";
import { DistributionCurve } from "./DistributionCurve";

type DailyTab = "overall" | 0 | 1 | 2 | 3 | 4;

interface LeaderboardPanelProps {
  mode: GameMode;
  dateKey: string;
  dailyRounds: DailyRoundConfig[];
  dailyResults: DailyRoundResult[];
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  taScoreKey?: number;
  allowModeSwitch?: boolean;
  compact?: boolean;
}

export function LeaderboardPanel({
  mode,
  dateKey,
  dailyRounds,
  dailyResults,
  playerName,
  onPlayerNameChange,
  taScoreKey = 0,
  allowModeSwitch = false,
  compact = false,
}: LeaderboardPanelProps) {
  const [section, setSection] = useState<GameMode>(mode);
  const [dailyTab, setDailyTab] = useState<DailyTab>("overall");
  const [taPeriod, setTaPeriod] = useState<TimeAttackPeriod>("all-time");
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(playerName);
  const [nameError, setNameError] = useState<string | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const [remoteDaily, setRemoteDaily] = useState<RemoteDailyLeaderboard | null>(
    null
  );
  const [remoteTaRuns, setRemoteTaRuns] = useState<
    StoredTimeAttackRun[] | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    void fetchDailyLeaderboard(dateKey).then((data) => {
      if (!cancelled && data) setRemoteDaily(data);
    });
    return () => {
      cancelled = true;
    };
  }, [dateKey, dailyResults.length, taScoreKey, playerName]);

  useEffect(() => {
    let cancelled = false;
    void fetchTimeAttackRunsApi(taPeriod, dateKey).then((runs) => {
      if (!cancelled && runs) setRemoteTaRuns(runs);
    });
    return () => {
      cancelled = true;
    };
  }, [taPeriod, dateKey, taScoreKey, playerName]);

  // Sync section when parent mode changes
  useEffect(() => {
    setSection(mode);
  }, [mode]);

  const deviceId = useMemo(() => getDeviceId(), []);

  const dailyData = useMemo(() => {
    if (dailyTab === "overall") {
      return buildDailyOverallLeaderboard(
        dailyResults,
        playerName,
        remoteDaily?.overall ?? [],
        deviceId
      );
    }
    const remoteRound = (remoteDaily?.rounds[dailyTab] ?? []).map((r) => ({
      puzzleId: r.puzzleId,
      solved: r.solved,
      timeUsedSec: r.timeUsedSec,
      elo: r.elo,
      maxElo: dailyRounds[dailyTab].maxElo,
      tier: r.tier,
      wrongAttempts: 0,
      name: r.name,
      deviceId: r.deviceId,
    }));
    return buildPuzzleLeaderboard(
      dailyRounds[dailyTab].puzzle,
      dailyResults[dailyTab],
      playerName,
      remoteRound,
      dailyRounds[dailyTab].maxElo,
      deviceId
    );
  }, [dailyTab, dailyRounds, dailyResults, playerName, remoteDaily, deviceId]);

  const taData = useMemo(() => {
    const localRuns = loadTimeAttackRunsForPeriod(taPeriod, dateKey);
    const mergedRuns = remoteTaRuns ? [...localRuns, ...remoteTaRuns] : localRuns;
    return buildTimeAttackLeaderboard(
      taPeriod,
      dateKey,
      mergedRuns,
      playerName,
      deviceId
    );
  }, [taPeriod, dateKey, playerName, taScoreKey, remoteTaRuns, deviceId]);

  useEffect(
    () => () => {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    },
    []
  );

  const commitName = () => {
    const trimmed = draftName.trim();
    if (trimmed && containsProfanity(trimmed)) {
      setDraftName(playerName);
      setEditingName(false);
      setNameError("Name not allowed");
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = window.setTimeout(() => {
        setNameError(null);
        errorTimerRef.current = null;
      }, 2800);
      return;
    }
    setNameError(null);
    const saved = savePlayerName(draftName);
    onPlayerNameChange(saved);
    setDraftName(saved);
    setEditingName(false);
  };

  const dailyRows = useMemo(
    () => selectLeaderboardWindow(dailyData.entries, 8),
    [dailyData.entries]
  );

  const taRows = useMemo(
    () => selectLeaderboardWindow(taData.entries, 8),
    [taData.entries]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {allowModeSwitch ? (
          <div className="inline-flex rounded bg-[#161512] p-0.5 border border-[#2D2A25] text-xs">
            <button
              onClick={() => setSection("daily")}
              className={`px-3 py-1 rounded font-medium transition cursor-pointer ${
                section === "daily"
                  ? "bg-[#2A2723] text-[#ECE8DF]"
                  : "text-[#9C968B] hover:text-[#ECE8DF]"
              }`}
            >
              Daily
            </button>
            <button
              onClick={() => setSection("time-attack")}
              className={`px-3 py-1 rounded font-medium transition cursor-pointer ${
                section === "time-attack"
                  ? "bg-[#2A2723] text-[#ECE8DF]"
                  : "text-[#9C968B] hover:text-[#ECE8DF]"
              }`}
            >
              Time Attack
            </button>
          </div>
        ) : (
          <span className="text-xs font-medium text-[#9C968B]">
            {section === "daily"
              ? dailyTab === "overall"
                ? "Daily Leaderboard"
                : `Puzzle #${dailyTab + 1} Leaderboard`
              : "Time Attack Leaderboard"}
          </span>
        )}

        {editingName ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitName();
            }}
          >
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={18}
              autoFocus
              onBlur={commitName}
              className="w-28 rounded border border-[#36322C] bg-[#161512] px-2 py-0.5 text-xs text-[#ECE8DF] outline-none focus:border-[#6D914E]"
            />
          </form>
        ) : (
          <div className="flex items-center gap-2">
            {nameError && (
              <span className="text-[11px] text-[#E5786E]" role="alert">
                {nameError}
              </span>
            )}
            <button
              onClick={() => {
                setNameError(null);
                setDraftName(playerName);
                setEditingName(true);
              }}
              className="inline-flex items-center gap-1 text-xs text-[#9C968B] hover:text-[#ECE8DF] transition cursor-pointer"
              title="Edit handle"
            >
              <span className="tabular-nums">{playerName}</span>
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {section === "daily" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-6 gap-1">
            {([0, 1, 2, 3, 4] as const).map((idx) => {
              const solved = Boolean(dailyResults[idx]);
              return (
                <button
                  key={idx}
                  onClick={() => setDailyTab(idx)}
                  className={`rounded py-1 text-xs tabular-nums border transition cursor-pointer ${
                    dailyTab === idx
                      ? "border-[#6D914E] bg-[#6D914E]/15 text-[#ECE8DF]"
                      : solved
                      ? "border-[#2D2A25] bg-[#161512] text-[#82B88C] hover:border-[#3E3A33]"
                      : "border-[#2D2A25] bg-[#161512] text-[#787268] hover:text-[#ECE8DF]"
                  }`}
                >
                  #{idx + 1}
                </button>
              );
            })}
            <button
              onClick={() => setDailyTab("overall")}
              className={`rounded py-1 text-xs font-medium border transition cursor-pointer ${
                dailyTab === "overall"
                  ? "border-[#6D914E] bg-[#6D914E]/15 text-[#ECE8DF]"
                  : "border-[#2D2A25] bg-[#161512] text-[#9C968B] hover:text-[#ECE8DF]"
              }`}
            >
              Total
            </button>
          </div>

          <div className="border-t border-[#2D2A25] pt-3">
            <DistributionCurve
              data={dailyData}
              direction="score"
              height={compact ? 78 : 96}
            />
          </div>

          <div className="divide-y divide-[#2D2A25] border-t border-[#2D2A25]">
            {dailyRows.length === 0 ? (
              <div className="px-2 py-3 text-center text-xs text-[#787268]">
                {dailyTab === "overall"
                  ? "Finish all 5 daily puzzles to record your total."
                  : dailyResults[dailyTab] && !dailyResults[dailyTab].solved
                  ? `Skipped - ${formatElo(dailyResults[dailyTab].elo)} Elo.`
                  : "Solve this puzzle to record your score."}
              </div>
            ) : (
              dailyRows.map((entry, idx) => {
                const prev = idx > 0 ? dailyRows[idx - 1] : null;
                const hasGap = prev && entry.rank - prev.rank > 1;
                const tierMeta = SPEED_TIER_META[entry.tier];
                return (
                  <div key={`${entry.rank}-${entry.name}`}>
                    {hasGap && (
                      <div className="px-2 py-0.5 text-center tabular-nums text-[10px] text-[#5E5951]">
                        ···
                      </div>
                    )}
                    <div
                      className={`flex items-center justify-between px-2 py-1.5 text-xs ${
                        entry.isYou ? "bg-[#6D914E]/15 rounded-xs" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="tabular-nums text-[#787268] w-8 shrink-0">
                          #{entry.rank}
                        </span>
                        <span
                          className={`truncate ${
                            entry.isYou
                              ? "font-semibold text-[#ECE8DF]"
                              : "text-[#C8C2B6]"
                          }`}
                        >
                          {entry.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        {dailyTab !== "overall" && (
                          <span className={`text-[10px] font-semibold ${tierMeta.color}`}>
                            {entry.tier}
                          </span>
                        )}
                        <span className="text-[#9C968B] w-10 text-right">
                          {entry.timeSec.toFixed(1)}s
                        </span>
                        <span className="text-[#ECE8DF] font-semibold w-14 text-right">
                          {formatElo(entry.elo)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: "daily", label: "Daily" },
                { id: "weekly", label: "Weekly" },
                { id: "all-time", label: "All-Time" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTaPeriod(tab.id)}
                className={`rounded py-1 text-xs font-medium border transition cursor-pointer ${
                  taPeriod === tab.id
                    ? "border-[#6D914E] bg-[#6D914E]/15 text-[#ECE8DF]"
                    : "border-[#2D2A25] bg-[#161512] text-[#9C968B] hover:text-[#ECE8DF]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="border-t border-[#2D2A25] pt-2.5 flex items-center justify-between text-xs">
            <span className="text-[#9C968B]">{taData.periodLabel}</span>
            {taData.totalPlayers > 0 ? (
              <span className="tabular-nums text-[#ECE8DF]">
                {taData.totalPlayers} {taData.totalPlayers === 1 ? "run" : "runs"}
              </span>
            ) : (
              <span className="text-[#787268]">No runs yet</span>
            )}
          </div>

          <div className="divide-y divide-[#2D2A25] border-t border-[#2D2A25]">
            <div className="flex items-center justify-between px-2 py-1.5 text-[11px] tabular-nums text-[#787268]">
              <span>Player</span>
              <div className="flex items-center gap-2.5">
                <span className="w-10 text-right">Solved</span>
                <span className="w-10 text-right">Avg</span>
                <span className="w-12 text-right">Score</span>
              </div>
            </div>
            {taRows.length === 0 ? (
              <div className="px-2 py-3 text-center text-xs text-[#787268]">
                Finish a Time Attack run to record it here.
              </div>
            ) : (
              taRows.map((entry, idx) => {
                const prev = idx > 0 ? taRows[idx - 1] : null;
                const hasGap = prev && entry.rank - prev.rank > 1;
                return (
                  <div key={`${entry.rank}-${entry.name}-${entry.score}`}>
                    {hasGap && (
                      <div className="px-2 py-0.5 text-center tabular-nums text-[10px] text-[#5E5951]">
                        ···
                      </div>
                    )}
                    <div
                      className={`flex items-center justify-between px-2 py-1.5 text-xs ${
                        entry.isYou ? "bg-[#6D914E]/15 rounded-xs" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="tabular-nums text-[#787268] w-8 shrink-0">
                          #{entry.rank}
                        </span>
                        <span
                          className={`truncate ${
                            entry.isYou
                              ? "font-semibold text-[#ECE8DF]"
                              : "text-[#C8C2B6]"
                          }`}
                        >
                          {entry.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        <span className="text-[#82B88C] w-10 text-right">
                          {entry.solvedCount}
                        </span>
                        <span className="text-[#9C968B] w-10 text-right">
                          {entry.avgSolveSec !== null
                            ? `${entry.avgSolveSec.toFixed(1)}s`
                            : "-"}
                        </span>
                        <span className="text-[#ECE8DF] font-semibold w-12 text-right">
                          {entry.score.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
