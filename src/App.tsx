import { useEffect, useMemo, useRef, useState } from "react";
import type { Square } from "chess.js";
import {
  ArrowRight,
  BarChart3,
  ExternalLink,
  HelpCircle,
  RotateCcw,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { DailyRoundConfig } from "./types/puzzle";
import {
  evaluateBlunderMove,
  formatEval,
  formatUciAsSan,
  getDifficultySummary,
} from "./engine/chessLogic";
import { fetchDailyPuzzles, trackEvent } from "./engine/api";
import {
  calculateDailyRoundElo,
  DAILY_MIN_ELO_PER_GAME,
  DAILY_TAPER_END_SEC,
  DAILY_WRONG_PENALTY_ELO,
  formatElo,
  getDailyEloTitle,
  getLocalDateKey,
  getTimeAttackBonus,
  SPEED_TIER_META,
} from "./engine/dailySelector";
import { soundEngine } from "./engine/sound";
import {
  dismissNamePrompt,
  getGuestHandle,
  hasPromptedName,
  loadPlayerName,
  loadSoundPref,
  savePlayerName,
  saveSoundPref,
} from "./engine/storage";
import {
  TIME_ATTACK_START_SEC,
  TA_SKIP_COST_SEC,
  useBlunderGame,
} from "./hooks/useBlunderGame";
import { BrandMark } from "./components/BrandMark";
import { PuzzleBoard } from "./components/PuzzleBoard";
import { DifficultyBadge } from "./components/DifficultyBadge";
import { TierFlash } from "./components/TierFlash";
import { StartOverlay } from "./components/StartOverlay";
import { RoundSolvedOverlay } from "./components/RoundSolvedOverlay";
import { DailyCompleteOverlay } from "./components/DailyCompleteOverlay";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { LeaderboardModal } from "./components/LeaderboardModal";
import { NamePromptModal } from "./components/NamePromptModal";
import { HowToPlayModal } from "./components/HowToPlayModal";
import { DailySummaryModal } from "./components/DailySummaryModal";
import { TimeAttackSummaryModal } from "./components/TimeAttackSummaryModal";

export default function App() {
  const [dailyRounds, setDailyRounds] = useState<DailyRoundConfig[] | null>(
    null
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    const dateKey = getLocalDateKey();
    fetchDailyPuzzles(dateKey)
      .then((res) => {
        if (!cancelled) {
          if (res && res.rounds.length === 5) {
            setDailyRounds(res.rounds);
          } else {
            setLoadFailed(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [retryNonce]);

  if (!dailyRounds) {
    return (
      <div className="min-h-screen bg-[#161512] text-[#ECE8DF] flex flex-col">
        <header className="border-b border-[#2B2823] bg-[#1B1A16]">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center gap-2 sm:gap-2.5">
            <BrandMark />
            <span className="hidden sm:inline font-semibold tracking-tight text-base text-[#ECE8DF]">
              BLUNDERMATE
            </span>
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          {loadFailed ? (
            <div className="rounded-lg bg-[#201E1B] border border-[#2D2A25] p-6 text-center space-y-3">
              <div className="text-sm text-[#ECE8DF]">
                Could not connect to puzzle server.
              </div>
              <button
                onClick={() => setRetryNonce((n) => n + 1)}
                className="rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold px-4 py-2 text-sm transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="w-full max-w-[420px] aspect-square rounded-lg bg-[#201E1B] border border-[#2D2A25] flex items-center justify-center text-sm text-[#9C968B]">
              Loading puzzles...
            </div>
          )}
        </main>
      </div>
    );
  }

  return <BlundermateArena dailyRounds={dailyRounds} />;
}

function BlundermateArena({
  dailyRounds,
}: {
  dailyRounds: DailyRoundConfig[];
}) {
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [namePromptOpen, setNamePromptOpen] = useState(false);
  const [completedBoardInspected, setCompletedBoardInspected] = useState(false);
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const guestHandle = useMemo(() => getGuestHandle(), []);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const pref = loadSoundPref();
    soundEngine.setEnabled(pref);
    return pref;
  });

  const game = useBlunderGame(
    dailyRounds,
    howToPlayOpen || leaderboardOpen || namePromptOpen
  );

  const didTrackViewRef = useRef(false);

  useEffect(() => {
    if (didTrackViewRef.current) return;
    didTrackViewRef.current = true;
    trackEvent("page_view", {
      mode: game.mode,
      dateKey: game.dateKey,
      meta: { path: window.location.pathname },
    });
  }, [game.mode, game.dateKey]);

  useEffect(() => {
    document.title =
      game.mode === "daily"
        ? "Daily • Blundermate"
        : "Time Attack • Blundermate";
  }, [game.mode]);

  const handlePlayerNameChange = (name: string) => {
    setPlayerName(name);
    game.syncLeaderboardName(name);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setEnabled(next);
    saveSoundPref(next);
  };

  const { activePuzzle } = game;
  const isBoardInteractive =
    (game.mode === "daily" && game.dailyPhase === "playing") ||
    (game.mode === "time-attack" && game.taPhase === "playing");
  const isReadyGate =
    (game.mode === "daily" && game.dailyPhase === "ready") ||
    (game.mode === "time-attack" && game.taPhase === "ready");

  const currentDailyRound = game.dailyRounds[game.dailyRoundIdx];
  const currentDailyResult = game.dailyResults[game.dailyRoundIdx];
  const showSolvedOverlay =
    game.mode === "daily" &&
    game.dailyPhase === "round_end" &&
    game.dailyOverlayVisible &&
    Boolean(currentDailyResult);
  const showDailyCompleteOverlay =
    game.mode === "daily" &&
    game.dailyPhase === "round_end" &&
    game.dailyCompleted &&
    !showSolvedOverlay &&
    !completedBoardInspected;

  useEffect(() => {
    if (game.mode !== "daily") {
      setCompletedBoardInspected(false);
    }
  }, [game.mode]);

  const dailyTotalElo = game.dailyResults.reduce(
    (sum, r) => sum + (r?.elo ?? 0),
    0
  );
  const dailyEloTitle = getDailyEloTitle(dailyTotalElo);

  const dailyResultVisible =
    game.mode === "daily" &&
    (game.dailyPhase === "round_end" || game.dailyPhase === "animating") &&
    Boolean(currentDailyResult);

  const liveDailyScore = calculateDailyRoundElo(
    dailyResultVisible && currentDailyResult
      ? currentDailyResult.timeUsedSec
      : game.clockSec,
    currentDailyRound.maxElo
  );
  const liveDailyNetElo =
    dailyResultVisible && currentDailyResult
      ? currentDailyResult.elo
      : liveDailyScore.elo + game.dailyWrongAttempts * DAILY_WRONG_PENALTY_ELO;

  const isRoundSkipped =
    dailyResultVisible && Boolean(currentDailyResult && !currentDailyResult.solved);

  const dailyClockDisplayed =
    dailyResultVisible && currentDailyResult
      ? currentDailyResult.timeUsedSec
      : game.clockSec;

  const progressPct =
    game.mode === "daily"
      ? isRoundSkipped
        ? 0
        : Math.max(
            0,
            Math.min(
              100,
              ((Math.abs(liveDailyScore.elo) - Math.abs(DAILY_MIN_ELO_PER_GAME)) /
                Math.max(
                  1,
                  Math.abs(currentDailyRound.maxElo) -
                    Math.abs(DAILY_MIN_ELO_PER_GAME)
                )) *
                100
            )
          )
      : Math.max(
          0,
          Math.min(
            100,
            (game.clockSec / Math.max(TIME_ATTACK_START_SEC, game.clockSec)) * 100
          )
        );

  const isUrgent =
    game.mode === "time-attack" && isBoardInteractive && game.clockSec <= 5;
  const isWarning =
    game.mode === "time-attack" &&
    isBoardInteractive &&
    game.clockSec > 5 &&
    game.clockSec <= 10;

  const avgTaSolve =
    game.taSolveTimes.length > 0
      ? game.taSolveTimes.reduce((a, b) => a + b, 0) / game.taSolveTimes.length
      : null;

  const showPostRound =
    (game.mode === "daily" &&
      game.dailyPhase === "round_end" &&
      Boolean(currentDailyResult)) ||
    (game.mode === "time-attack" && game.taPhase === "gameover");

  const diffSummary = useMemo(
    () => getDifficultySummary(activePuzzle),
    [activePuzzle]
  );

  return (
    <div className="min-h-screen bg-[#161512] text-[#ECE8DF] flex flex-col">
      <header className="border-b border-[#2B2823] bg-[#1B1A16]">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <BrandMark />
            <span className="hidden sm:inline font-semibold tracking-tight text-base text-[#ECE8DF]">
              BLUNDERMATE
            </span>
          </div>

          <nav className="flex items-center rounded bg-[#161512] p-0.5 border border-[#2D2A25]">
            <button
              onClick={() => game.switchMode("daily")}
              className={`rounded px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                game.mode === "daily"
                  ? "bg-[#2A2723] text-[#ECE8DF]"
                  : "text-[#9C968B] hover:text-[#ECE8DF]"
              }`}
            >
              Daily
              <span className="hidden sm:inline tabular-nums text-[#9C968B] ml-1.5">
                {game.dailyCompleted
                  ? `${formatElo(dailyTotalElo)} Elo`
                  : `#${game.dailyNumber}`}
              </span>
            </button>
            <button
              onClick={() => game.switchMode("time-attack")}
              className={`rounded px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                game.mode === "time-attack"
                  ? "bg-[#2A2723] text-[#ECE8DF]"
                  : "text-[#9C968B] hover:text-[#ECE8DF]"
              }`}
            >
              Time Attack
              {game.taRecord.bestSolved > 0 && (
                <span className="hidden sm:inline tabular-nums text-[#9C968B] ml-1.5">
                  PB {game.taRecord.bestSolved}
                </span>
              )}
            </button>
          </nav>

          <div className="flex items-center gap-1 shrink-0">
            {game.mode === "daily" && game.dailyCompleted && (
              <button
                onClick={() => game.setDailySummaryOpen(true)}
                className="hidden sm:inline-flex items-center rounded border border-[#2D2A25] bg-[#201E1B] hover:bg-[#2A2723] px-2.5 py-1 text-xs text-[#ECE8DF] transition cursor-pointer"
              >
                Summary
              </button>
            )}
            <button
              onClick={() => {
                setLeaderboardOpen(true);
                trackEvent("leaderboard_open", {
                  mode: game.mode,
                  dateKey: game.dateKey,
                });
              }}
              className="rounded p-1.5 text-[#9C968B] hover:text-[#ECE8DF] hover:bg-[#2A2723] transition cursor-pointer"
              aria-label="Leaderboards"
              title="Leaderboards"
            >
              <BarChart3 className="w-4 h-4" />
            </button>
            <button
              onClick={toggleSound}
              className="rounded p-1.5 text-[#9C968B] hover:text-[#ECE8DF] hover:bg-[#2A2723] transition cursor-pointer"
              aria-label={soundEnabled ? "Mute sound" : "Enable sound"}
              title={soundEnabled ? "Mute sound" : "Enable sound"}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={() => {
                setHowToPlayOpen(true);
                trackEvent("rules_open", {
                  mode: game.mode,
                  dateKey: game.dateKey,
                });
              }}
              className="rounded p-1.5 text-[#9C968B] hover:text-[#ECE8DF] hover:bg-[#2A2723] transition cursor-pointer"
              aria-label="Rules"
              title="Rules"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px] gap-5 lg:gap-8 items-start">
        <section className="flex flex-col items-center gap-2.5">
          <div className="w-full max-w-[680px] flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-3.5 w-3.5 shrink-0 rounded-xs border bg-[#EEEED2] border-[#B8B4A6]" />
              <span className="text-xs sm:text-base font-medium text-[#ECE8DF] truncate">
                <span className="hidden sm:inline">White to blunder Mate in 1</span>
                <span className="sm:hidden">White to blunder M1</span>
              </span>
              {activePuzzle.inCheck && (
                <span className="shrink-0 rounded bg-[#D94A3D]/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#E5786E]">
                  Check
                </span>
              )}
            </div>

            <DifficultyBadge
              tier={activePuzzle.difficultyTier}
              rating={activePuzzle.difficultyRating}
            />
          </div>

          <div className="relative w-full max-w-[680px]">
            <PuzzleBoard
              puzzleKey={`${activePuzzle.id}-${game.puzzleNonce}`}
              fen={game.boardView.fen}
              orientation="white"
              interactive={isBoardInteractive}
              dimmed={isReadyGate || showSolvedOverlay || showDailyCompleteOverlay}
              shakeKey={game.shakeKey}
              highlightSquares={game.boardView.highlights}
              arrows={game.boardView.arrows}
              wrongMoveEvent={game.wrongMoveToast}
              onAttemptMove={game.attemptMove}
            />

            <TierFlash flash={game.tierFlash} />

            {isReadyGate && (
              <StartOverlay
                mode={game.mode}
                dailyNumber={game.dailyNumber}
                roundIdx={game.dailyRoundIdx}
                onStart={() =>
                  game.mode === "daily"
                    ? game.startDailyRound(game.dailyRoundIdx)
                    : game.startTimeAttack()
                }
                onSwitchMode={game.switchMode}
                onOpenRules={() => setHowToPlayOpen(true)}
              />
            )}

            {showSolvedOverlay && currentDailyResult && (
              <RoundSolvedOverlay
                result={currentDailyResult}
                roundIdx={game.dailyRoundIdx}
                dailyCompleted={game.dailyCompleted}
                onContinue={() => game.startDailyRound(game.dailyRoundIdx + 1)}
                onOpenSummary={() => {
                  game.dismissDailyOverlay();
                  game.setDailySummaryOpen(true);
                }}
                onInspectBoard={() => {
                  game.dismissDailyOverlay();
                  if (game.dailyCompleted) setCompletedBoardInspected(true);
                }}
              />
            )}

            {showDailyCompleteOverlay && (
              <DailyCompleteOverlay
                dateKey={game.dateKey}
                onPlayTimeAttack={() => game.switchMode("time-attack")}
                onOpenSummary={() => game.setDailySummaryOpen(true)}
                onInspectBoard={() => setCompletedBoardInspected(true)}
              />
            )}
          </div>

          <div className="w-full max-w-[680px] min-h-[32px] flex items-center justify-between gap-2 text-xs sm:text-sm px-0.5">
            {game.feedback ? (
              <span
                className={
                  game.feedback.tone === "good"
                    ? "text-[#82B88C] font-medium tabular-nums"
                    : game.feedback.tone === "bad"
                    ? "text-[#D94A3D] font-medium"
                    : "text-[#DFB056]"
                }
              >
                {game.feedback.text}
              </span>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="tabular-nums text-[11px] text-[#666057]">
                #{activePuzzle.id}
              </span>
              {game.mode === "daily" && game.dailyPhase === "playing" && (
                <button
                  onClick={game.skipDailyRound}
                  className="inline-flex items-center gap-1.5 rounded border border-[#3E3A33] bg-[#2A2723] hover:bg-[#35312B] hover:border-[#524C43] px-3.5 py-1.5 text-xs sm:text-sm font-medium text-[#ECE8DF] transition cursor-pointer"
                >
                  <SkipForward className="w-4 h-4 text-[#DFB056]" />
                  <span>Skip</span>
                  <span className="tabular-nums text-[#DFB056]">
                    {formatElo(game.dailyWrongAttempts * DAILY_WRONG_PENALTY_ELO)} Elo
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        <aside className="rounded-lg bg-[#201E1B] border border-[#2D2A25] divide-y divide-[#2D2A25]">
          <div className="p-4 sm:p-5 space-y-3.5">
            <div className="flex items-baseline justify-between">
              <div
                className={`tabular-nums text-4xl sm:text-5xl font-semibold tracking-tight ${
                  isUrgent
                    ? "text-[#D94A3D]"
                    : isWarning
                    ? "text-[#DFB056]"
                    : "text-[#ECE8DF]"
                }`}
              >
                {(game.mode === "daily"
                  ? dailyClockDisplayed
                  : game.clockSec
                ).toFixed(1)}
                <span className="text-base sm:text-lg text-[#787268] ml-0.5">s</span>
              </div>

              <div className="flex items-center gap-2">
                {game.deltaToast && (
                  <span
                    key={game.deltaToast.id}
                    className={`animate-float-delta tabular-nums text-xs font-semibold ${
                      game.deltaToast.tone === "good"
                        ? "text-[#82B88C]"
                        : game.deltaToast.tone === "bad"
                        ? "text-[#D94A3D]"
                        : "text-[#DFB056]"
                    }`}
                  >
                    {game.deltaToast.text}
                  </span>
                )}
                {game.mode === "daily" ? (
                  <div className="text-right">
                    <div className="tabular-nums text-sm font-semibold text-[#ECE8DF]">
                      {formatElo(liveDailyNetElo)} Elo
                    </div>
                    <div
                      className={`tabular-nums text-[10px] font-semibold ${
                        isRoundSkipped
                          ? "text-[#787268]"
                          : SPEED_TIER_META[liveDailyScore.tier].color
                      }`}
                    >
                      {isRoundSkipped ? "SKIPPED" : liveDailyScore.tier}
                    </div>
                  </div>
                ) : (
                  <span className="tabular-nums text-xs font-semibold text-[#82B88C]">
                    +{getTimeAttackBonus(activePuzzle.difficultyTier)}s
                  </span>
                )}
              </div>
            </div>

            <div className="h-1 w-full rounded-full bg-[#2D2A25] overflow-hidden">
              <div
                className={`h-full transition-[width,background-color] duration-150 ${
                  game.mode === "daily"
                    ? isRoundSkipped
                      ? "bg-[#5E5951]"
                      : SPEED_TIER_META[liveDailyScore.tier].bar
                    : isUrgent
                    ? "bg-[#D94A3D]"
                    : isWarning
                    ? "bg-[#DFB056]"
                    : "bg-[#6D914E]"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {game.mode === "daily" ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-xs text-[#9C968B]">
                  <span>
                    <strong className="tabular-nums text-[#ECE8DF]">
                      {formatElo(dailyTotalElo)}
                    </strong>
                    {" / -2,800 Elo"}
                  </span>
                  <span className="tabular-nums text-[11px]">
                    {game.dailyCompleted && dailyTotalElo <= -1500 ? (
                      <span className={`font-semibold ${dailyEloTitle.color}`}>
                        {dailyEloTitle.title}
                      </span>
                    ) : dailyClockDisplayed >= DAILY_TAPER_END_SEC ? (
                      `${formatElo(DAILY_MIN_ELO_PER_GAME)} floor`
                    ) : (
                      `${game.dailyStreak}d streak`
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {game.dailyRounds.map((cfg, idx) => {
                    const res = game.dailyResults[idx];
                    const isCurrent = idx === game.dailyRoundIdx;
                    const canInspect = game.dailyCompleted || Boolean(res);
                    const tierMeta =
                      res && res.solved ? SPEED_TIER_META[res.tier] : null;
                    return (
                      <button
                        key={cfg.puzzle.id}
                        disabled={!canInspect && !isCurrent}
                        onClick={() => {
                          if (game.dailyCompleted) setCompletedBoardInspected(true);
                          game.inspectDailyRound(idx);
                        }}
                        className={`rounded py-2 text-center border text-xs transition ${
                          isCurrent
                            ? "border-[#ECE8DF]/45 bg-[#2A2723] text-[#ECE8DF]"
                            : tierMeta
                            ? `${tierMeta.border} ${tierMeta.bg} ${tierMeta.color} cursor-pointer`
                            : res
                            ? "border-[#2D2A25] bg-[#161512] text-[#787268] cursor-pointer"
                            : "border-[#2D2A25] bg-[#161512] text-[#5E5951]"
                        }`}
                      >
                        <div className="tabular-nums text-[10px] text-[#9C968B]">
                          #{idx + 1}
                        </div>
                        <div className="tabular-nums text-[11px] font-semibold mt-0.5">
                          {res ? formatElo(res.elo) : isCurrent ? "•" : "-"}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {game.dailyPhase === "round_end" && (
                  <div className="pt-1">
                    {!game.dailyCompleted && game.dailyRoundIdx < 4 ? (
                      <button
                        onClick={() =>
                          game.startDailyRound(game.dailyRoundIdx + 1)
                        }
                        className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#6D914E] hover:bg-[#7AA058] text-white font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
                      >
                        <span>Next Position</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : game.dailyCompleted ? (
                      <button
                        onClick={() => game.setDailySummaryOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-2 rounded border border-[#302D28] bg-[#2A2723] hover:bg-[#332F2A] text-[#ECE8DF] font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
                      >
                        <Trophy className="w-4 h-4 text-[#DFB056]" />
                        <span>View Daily Summary</span>
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 text-[#9C968B]">
                  <span>
                    Solved{" "}
                    <strong className="tabular-nums text-[#ECE8DF]">
                      {game.taSolvedCount}
                    </strong>
                  </span>
                  <span>
                    Score{" "}
                    <strong className="tabular-nums text-[#ECE8DF]">
                      {game.taScore}
                    </strong>
                  </span>
                  {avgTaSolve !== null && (
                    <span>
                      Avg{" "}
                      <strong className="tabular-nums text-[#ECE8DF]">
                        {avgTaSolve.toFixed(1)}s
                      </strong>
                    </span>
                  )}
                </div>

                {game.taPhase === "playing" ? (
                  <button
                    onClick={game.skipTimeAttack}
                    className="rounded border border-[#302D28] bg-[#2A2723] hover:bg-[#332F2A] px-3 py-1.5 text-xs sm:text-sm text-[#ECE8DF] transition cursor-pointer"
                  >
                    Skip <span className="tabular-nums text-[#DFB056]">-{TA_SKIP_COST_SEC}s</span>
                  </button>
                ) : game.taPhase === "gameover" ? (
                  <button
                    onClick={game.startTimeAttack}
                    className="inline-flex items-center gap-1.5 rounded bg-[#6D914E] hover:bg-[#7AA058] px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {game.mode === "time-attack" &&
            game.taLastFeedback &&
            game.taPhase === "playing" && (
              <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-[#9C968B]">
                  Last:{" "}
                  <span className="tabular-nums text-[#ECE8DF]">
                    {game.taLastFeedback.san}?? → {game.taLastFeedback.mateSan}
                  </span>
                </span>
                <span className="tabular-nums font-medium text-[#82B88C]">
                  +{game.taLastFeedback.bonus}s
                </span>
              </div>
            )}

          <div className="p-4 sm:p-5 space-y-3 text-xs sm:text-sm">
            <div className="flex items-center justify-between text-[#9C968B]">
              <span>
                Rating of original game{" "}
                <strong className="tabular-nums text-[#ECE8DF]">
                  {activePuzzle.averageLichessElo}
                </strong>
              </span>
              <span>
                Eval{" "}
                <strong className="tabular-nums text-[#ECE8DF]">
                  {formatEval(activePuzzle.eval)}
                </strong>
              </span>
              <span>
                <strong className="tabular-nums text-[#ECE8DF]">
                  {showPostRound
                    ? `${diffSummary.losingMovesCount}/${diffSummary.legalMovesCount}`
                    : diffSummary.legalMovesCount}
                </strong>{" "}
                {showPostRound ? "lose" : "legal"}
              </span>
            </div>

            {showPostRound && (
              <div className="pt-3 border-t border-[#2D2A25] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#9C968B]">
                    Motif:{" "}
                    <strong className="text-[#ECE8DF]">
                      {diffSummary.mechanism}
                    </strong>
                  </span>

                  <div className="inline-flex rounded bg-[#161512] p-0.5 border border-[#2D2A25] text-[11px]">
                    {(["original", "blunder", "mate"] as const).map((step) => (
                      <button
                        key={step}
                        onClick={() => {
                          game.dismissDailyOverlay();
                          if (game.dailyCompleted) setCompletedBoardInspected(true);
                          game.setInspectStep(step);
                          const pUci =
                            game.mode === "daily" &&
                            currentDailyResult?.playedMoveUci
                              ? currentDailyResult.playedMoveUci
                              : activePuzzle.bestHintMove;
                          const mUci =
                            game.mode === "daily" &&
                            currentDailyResult?.mateMoveUci
                              ? currentDailyResult.mateMoveUci
                              : activePuzzle.bestHintMate;
                          game.showSequenceOnBoard(activePuzzle, pUci, mUci, step);
                        }}
                        className={`px-2 py-0.5 rounded capitalize transition cursor-pointer ${
                          game.inspectStep === step
                            ? "bg-[#2A2723] text-[#ECE8DF] font-medium"
                            : "text-[#9C968B] hover:text-[#ECE8DF]"
                        }`}
                      >
                        {step}
                      </button>
                    ))}
                  </div>
                </div>

                {activePuzzle.losingMoves.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#9C968B] mr-0.5">Blunders:</span>
                    {activePuzzle.losingMoves.slice(0, 8).map((uci) => {
                      const san = formatUciAsSan(activePuzzle.fen, uci);
                      return (
                        <button
                          key={uci}
                          onClick={() => {
                            const evalRes = evaluateBlunderMove(
                              activePuzzle.fen,
                              uci.slice(0, 2) as Square,
                              uci.slice(2, 4) as Square,
                              (uci[4] as "q" | "r" | "b" | "n" | undefined) ?? "q"
                            );
                            if (evalRes.mateMove) {
                              game.dismissDailyOverlay();
                              if (game.dailyCompleted) setCompletedBoardInspected(true);
                              game.setInspectStep("mate");
                              game.showSequenceOnBoard(
                                activePuzzle,
                                uci,
                                evalRes.mateMove.uci,
                                "mate"
                              );
                            }
                          }}
                          className="rounded border border-[#302D28] bg-[#161512] hover:border-[#D94A3D]/60 px-1.5 py-0.5 tabular-nums text-[11px] text-[#ECE8DF] transition cursor-pointer"
                        >
                          {san}??
                        </button>
                      );
                    })}
                    {activePuzzle.losingMoves.length > 8 && (
                      <span className="text-[11px] text-[#787268]">
                        +{activePuzzle.losingMoves.length - 8}
                      </span>
                    )}
                  </div>
                )}

                {activePuzzle.link && (
                  <a
                    href={activePuzzle.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#9C968B] hover:text-[#ECE8DF] transition"
                  >
                    {activePuzzle.flipped
                      ? "Open game on Lichess (mirrored to White)"
                      : "Open game on Lichess"}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="p-4 sm:p-5">
            <LeaderboardPanel
              mode={game.mode}
              dateKey={game.dateKey}
              dailyRounds={game.dailyRounds}
              dailyResults={game.dailyResults}
              playerName={playerName}
              onPlayerNameChange={handlePlayerNameChange}
              taScoreKey={game.taRecord.totalRuns + game.leaderboardVersion}
              compact
            />
          </div>
        </aside>
      </main>

      <HowToPlayModal
        open={howToPlayOpen}
        onClose={() => setHowToPlayOpen(false)}
      />

      <DailySummaryModal
        open={game.dailySummaryOpen}
        dailyNumber={game.dailyNumber}
        dateKey={game.dateKey}
        rounds={game.dailyRounds}
        results={game.dailyResults}
        streak={game.dailyStreak}
        onClose={() => {
          game.setDailySummaryOpen(false);
          if (!hasPromptedName()) setNamePromptOpen(true);
        }}
        onSwitchToTimeAttack={() => game.switchMode("time-attack")}
        onOpenLeaderboard={() => setLeaderboardOpen(true)}
      />

      <TimeAttackSummaryModal
        open={game.taSummaryOpen}
        dateKey={game.dateKey}
        solvedCount={game.taSolvedCount}
        score={game.taScore}
        avgSolveSec={avgTaSolve}
        hardestSolved={game.taHardestSolved}
        missedPuzzle={game.taPuzzle}
        record={game.taRecord}
        onPlayAgain={game.startTimeAttack}
        onOpenLeaderboard={() => setLeaderboardOpen(true)}
        onClose={() => {
          game.setTaSummaryOpen(false);
          if (!hasPromptedName() && game.taScore > 0) setNamePromptOpen(true);
        }}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        initialMode={game.mode}
        dateKey={game.dateKey}
        dailyRounds={game.dailyRounds}
        dailyResults={game.dailyResults}
        playerName={playerName}
        onPlayerNameChange={handlePlayerNameChange}
        taScoreKey={game.taRecord.totalRuns + game.leaderboardVersion}
      />

      <NamePromptModal
        open={namePromptOpen}
        guestHandle={guestHandle}
        onSave={(name) => {
          const saved = savePlayerName(name);
          handlePlayerNameChange(saved);
          setNamePromptOpen(false);
        }}
        onStayAnonymous={() => {
          setPlayerName(dismissNamePrompt());
          setNamePromptOpen(false);
        }}
      />
    </div>
  );
}
