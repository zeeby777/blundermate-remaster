import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Square } from "chess.js";
import type {
  DailyDayProgress,
  DailyRoundConfig,
  DailyRoundResult,
  GameMode,
  Puzzle,
  TimeAttackRecord,
} from "../types/puzzle";
import type { BoardArrow } from "../components/PuzzleBoard";
import type { TierFlashData } from "../components/TierFlash";
import {
  evaluateBlunderMove,
  formatUciAsSan,
  replayUciSequence,
} from "../engine/chessLogic";
import {
  calculateDailyRoundElo,
  DAILY_WRONG_PENALTY_ELO,
  getDailyNumber,
  getLocalDateKey,
  getSpeedTier,
  getTimeAttackBonus,
} from "../engine/dailySelector";
import { soundEngine } from "../engine/sound";
import {
  fetchTimeAttackBatch,
  submitDailyRoundApi,
  submitTimeAttackRunApi,
  syncPlayerNameApi,
  trackEvent,
} from "../engine/api";
import {
  computeDailyStreak,
  getDeviceId,
  getIsoWeekKey,
  loadDailyStore,
  loadPlayerName,
  loadTimeAttackRecord,
  saveDailyDay,
  saveTimeAttackPeriodRun,
  updateTimeAttackRecord,
  updateTimeAttackRunPlayerName,
} from "../engine/storage";
import { useGameClock } from "./useGameClock";

export const TIME_ATTACK_START_SEC = 45;
export const TA_WRONG_PENALTY_SEC = 6;
export const TA_SKIP_COST_SEC = 15;

export type DailyPhase = "ready" | "playing" | "animating" | "round_end";
export type TimeAttackPhase = "ready" | "playing" | "animating" | "gameover";
export type InspectStep = "original" | "blunder" | "mate";

export interface DeltaToast {
  id: number;
  text: string;
  tone: "good" | "bad" | "neutral";
}

export interface FeedbackMessage {
  text: string;
  tone: "good" | "bad" | "neutral";
}

export interface BoardDisplayState {
  fen: string;
  arrows: BoardArrow[];
  highlights: Record<string, CSSProperties>;
}

const MATE_SQUARE_HIGHLIGHT: CSSProperties = {
  backgroundColor: "rgba(217, 74, 61, 0.52)",
};
const MATE_FROM_HIGHLIGHT: CSSProperties = {
  backgroundColor: "rgba(217, 74, 61, 0.26)",
};
const MOVE_FROM_HIGHLIGHT: CSSProperties = {
  backgroundColor: "rgba(214, 158, 46, 0.25)",
};
const MOVE_TO_HIGHLIGHT: CSSProperties = {
  backgroundColor: "rgba(214, 158, 46, 0.42)",
};
const MATE_ARROW_COLOR = "rgba(217, 74, 61, 0.88)";
const HINT_ARROW_COLOR = "rgba(214, 158, 46, 0.85)";

function getModeFromPathname(): GameMode {
  if (typeof window === "undefined") return "daily";
  const path = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  return path === "/time-attack" ? "time-attack" : "daily";
}

function getPathForMode(mode: GameMode): string {
  return mode === "time-attack" ? "/time-attack" : "/daily";
}

export function useBlunderGame(
  dailyRounds: DailyRoundConfig[],
  modalOpen: boolean
) {
  const [mode, setMode] = useState<GameMode>(() => getModeFromPathname());

  // Daily setup
  const dateKey = useMemo(() => getLocalDateKey(), []);
  const dailyNumber = useMemo(() => getDailyNumber(dateKey), [dateKey]);

  const initialStore = useMemo(() => loadDailyStore().days[dateKey], [dateKey]);

  const [dailyResults, setDailyResults] = useState<DailyRoundResult[]>(
    () => initialStore?.results ?? []
  );
  const [dailyCompleted, setDailyCompleted] = useState<boolean>(
    () => initialStore?.completed ?? false
  );
  const [dailyRoundIdx, setDailyRoundIdx] = useState<number>(() => {
    if (!initialStore) return 0;
    if (initialStore.completed) return 0;
    return Math.min(4, initialStore.results.length);
  });
  const [dailyPhase, setDailyPhase] = useState<DailyPhase>(() =>
    initialStore?.completed ? "round_end" : "ready"
  );
  const [dailyOverlayVisible, setDailyOverlayVisible] = useState(false);
  const [dailyWrongAttempts, setDailyWrongAttempts] = useState(0);
  const [dailyStreak, setDailyStreak] = useState(() =>
    computeDailyStreak(dateKey)
  );
  const [dailySummaryOpen, setDailySummaryOpen] = useState(false);

  // Time Attack setup (streamed in small batches from backend)
  const seenIdsRef = useRef<Set<string>>(new Set());
  const taQueueRef = useRef<Puzzle[]>([]);
  const taFetchingRef = useRef(false);
  const [taPhase, setTaPhase] = useState<TimeAttackPhase>("ready");
  const [taPuzzle, setTaPuzzle] = useState<Puzzle | null>(null);
  const [taSolvedCount, setTaSolvedCount] = useState(0);
  const [taScore, setTaScore] = useState(0);
  const [taSolveTimes, setTaSolveTimes] = useState<number[]>([]);
  const [taHardestSolved, setTaHardestSolved] = useState<Puzzle | null>(null);
  const [taPuzzleStartAt, setTaPuzzleStartAt] = useState<number>(0);
  const [taRecord, setTaRecord] = useState<TimeAttackRecord>(() =>
    loadTimeAttackRecord()
  );
  const [taSummaryOpen, setTaSummaryOpen] = useState(false);
  const [taLastFeedback, setTaLastFeedback] = useState<{
    san: string;
    mateSan: string;
    bonus: number;
  } | null>(null);

  // Shared board & feedback state
  const [boardView, setBoardView] = useState<BoardDisplayState>(() => ({
    fen: dailyRounds[dailyRoundIdx].puzzle.fen,
    arrows: [],
    highlights: {},
  }));
  const [inspectStep, setInspectStep] = useState<InspectStep>("mate");
  const [puzzleNonce, setPuzzleNonce] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [deltaToast, setDeltaToast] = useState<DeltaToast | null>(null);
  const [wrongMoveToast, setWrongMoveToast] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const [tierFlash, setTierFlash] = useState<TierFlashData | null>(null);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);

  const animTimeoutRef = useRef<number | null>(null);
  const flashTimeoutRef = useRef<number | null>(null);
  const didNormalizeUrlRef = useRef(false);
  const lastTaRunIdRef = useRef<string | null>(null);

  const clearAnimTimer = useCallback(() => {
    if (animTimeoutRef.current !== null) {
      window.clearTimeout(animTimeoutRef.current);
      animTimeoutRef.current = null;
    }
  }, []);

  const clearFlash = useCallback(() => {
    if (flashTimeoutRef.current !== null) {
      window.clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = null;
    }
    setTierFlash(null);
  }, []);

  useEffect(
    () => () => {
      clearAnimTimer();
      clearFlash();
    },
    [clearAnimTimer, clearFlash]
  );

  const triggerTierFlash = useCallback(
    (data: Omit<TierFlashData, "id">) => {
      if (flashTimeoutRef.current !== null) {
        window.clearTimeout(flashTimeoutRef.current);
      }
      setTierFlash({ ...data, id: Date.now() + Math.random() });
      flashTimeoutRef.current = window.setTimeout(() => {
        setTierFlash(null);
        flashTimeoutRef.current = null;
      }, 1600);
    },
    []
  );

  const activePuzzle =
    mode === "daily"
      ? dailyRounds[dailyRoundIdx].puzzle
      : (taPuzzle ?? dailyRounds[0].puzzle);

  const enqueueTaBatch = useCallback(
    async (targetSolvedCount: number, limit = 8): Promise<Puzzle[]> => {
      if (taFetchingRef.current) return [];
      taFetchingRef.current = true;
      try {
        const excludeIds = Array.from(seenIdsRef.current).slice(-200);
        const batch = await fetchTimeAttackBatch({
          solvedCount: targetSolvedCount,
          excludeIds,
          limit,
        });
        if (!batch || batch.length === 0) return [];
        const queuedIds = new Set(taQueueRef.current.map((p) => p.id));
        const fresh = batch.filter(
          (p) => !seenIdsRef.current.has(p.id) && !queuedIds.has(p.id)
        );
        const toAdd = fresh.length > 0 ? fresh : batch;
        taQueueRef.current.push(...toAdd);
        return toAdd;
      } finally {
        taFetchingRef.current = false;
      }
    },
    []
  );

  // Lazily fetch initial Time Attack batch only when in Time Attack mode
  useEffect(() => {
    if (mode !== "time-attack" || taPuzzle) return;
    let cancelled = false;
    void enqueueTaBatch(0, 8).then(() => {
      if (cancelled) return;
      const first = taQueueRef.current.shift();
      if (first) {
        seenIdsRef.current.add(first.id);
        setTaPuzzle(first);
        setBoardView({ fen: first.fen, arrows: [], highlights: {} });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, taPuzzle, enqueueTaBatch]);

  const triggerDelta = useCallback(
    (text: string, tone: DeltaToast["tone"]) => {
      setDeltaToast({ id: Date.now() + Math.random(), text, tone });
    },
    []
  );

  const showSequenceOnBoard = useCallback(
    (
      puzzle: Puzzle,
      playerUci: string,
      mateUci: string,
      step: InspectStep = "mate"
    ) => {
      const seq = replayUciSequence(puzzle.fen, playerUci, mateUci);
      if (!seq) {
        setBoardView({ fen: puzzle.fen, arrows: [], highlights: {} });
        return;
      }
      if (step === "original") {
        setBoardView({
          fen: puzzle.fen,
          arrows: [
            { from: seq.playerFrom, to: seq.playerTo, color: HINT_ARROW_COLOR },
          ],
          highlights: {
            [seq.playerFrom]: MOVE_FROM_HIGHLIGHT,
            [seq.playerTo]: MOVE_TO_HIGHLIGHT,
          },
        });
      } else if (step === "blunder") {
        setBoardView({
          fen: seq.afterPlayerFen,
          arrows: [
            { from: seq.mateFrom, to: seq.mateTo, color: MATE_ARROW_COLOR },
          ],
          highlights: {
            [seq.playerFrom]: MOVE_FROM_HIGHLIGHT,
            [seq.playerTo]: MOVE_TO_HIGHLIGHT,
          },
        });
      } else {
        setBoardView({
          fen: seq.afterMateFen,
          arrows: [
            { from: seq.mateFrom, to: seq.mateTo, color: MATE_ARROW_COLOR },
          ],
          highlights: {
            [seq.mateFrom]: MATE_FROM_HIGHLIGHT,
            [seq.mateTo]: MATE_SQUARE_HIGHLIGHT,
          },
        });
      }
    },
    []
  );

  const finalizeDailyRound = useCallback(
    (
      result: DailyRoundResult,
      options?: { deferPhaseEnd?: boolean; deferSummary?: boolean }
    ) => {
      setDailyResults((prev) => {
        const next = [...prev];
        next[dailyRoundIdx] = result;
        const completed = next.length === 5 && next.every(Boolean);
        const payload: DailyDayProgress = {
          dateKey,
          dailyNumber,
          results: next,
          completed,
        };
        saveDailyDay(payload);
        if (completed) {
          setDailyCompleted(true);
          setDailyStreak(computeDailyStreak(dateKey));
          setDailyOverlayVisible(false);
          if (!options?.deferSummary) {
            setDailySummaryOpen(true);
          }
        }
        return next;
      });
      if (!options?.deferPhaseEnd) {
        setDailyPhase("round_end");
      }
      setInspectStep("mate");
      void submitDailyRoundApi({
        dateKey,
        roundIndex: dailyRoundIdx,
        puzzleId: result.puzzleId,
        deviceId: getDeviceId(),
        playerName: loadPlayerName(),
        solved: result.solved,
        timeUsedSec: result.timeUsedSec,
        elo: result.elo,
        tier: result.tier,
        wrongAttempts: result.wrongAttempts,
      }).then((ok) => {
        if (ok) setLeaderboardVersion((v) => v + 1);
      });
    },
    [dailyRoundIdx, dateKey, dailyNumber]
  );

  const finalizeTimeAttack = useCallback(() => {
    clearAnimTimer();
    clearFlash();
    soundEngine.playTimeout();
    setTaPhase("gameover");
    const fastest =
      taSolveTimes.length > 0 ? Math.min(...taSolveTimes) : null;
    const avg =
      taSolveTimes.length > 0
        ? Number(
            (taSolveTimes.reduce((a, b) => a + b, 0) / taSolveTimes.length).toFixed(1)
          )
        : null;
    const updated = updateTimeAttackRecord({
      solvedCount: taSolvedCount,
      score: taScore,
      fastestSolveSec: fastest,
      hardestRating: taHardestSolved?.difficultyRating ?? 0,
    });
    if (taScore > 0) {
      const runId = saveTimeAttackPeriodRun(dateKey, {
        solvedCount: taSolvedCount,
        score: taScore,
        avgSolveSec: avg,
      });
      lastTaRunIdRef.current = runId;
      void submitTimeAttackRunApi({
        id: runId,
        dateKey,
        weekKey: getIsoWeekKey(dateKey),
        deviceId: getDeviceId(),
        playerName: loadPlayerName(),
        solvedCount: taSolvedCount,
        score: taScore,
        avgSolveSec: avg,
      }).then((ok) => {
        if (ok) setLeaderboardVersion((v) => v + 1);
      });
    }
    setTaRecord(updated);
    setTaSummaryOpen(true);
    setInspectStep("mate");
    if (taPuzzle) {
      showSequenceOnBoard(
        taPuzzle,
        taPuzzle.bestHintMove,
        taPuzzle.bestHintMate,
        "mate"
      );
    }
  }, [
    clearAnimTimer,
    clearFlash,
    dateKey,
    taSolveTimes,
    taSolvedCount,
    taScore,
    taHardestSolved,
    taPuzzle,
    showSequenceOnBoard,
  ]);

  const handleClockExpire = useCallback(() => {
    if (mode === "time-attack") {
      finalizeTimeAttack();
    }
  }, [mode, finalizeTimeAttack]);

  const handleWholeSecond = useCallback(
    (whole: number) => {
      if (mode === "time-attack" && whole <= 5 && whole > 0) {
        soundEngine.playTick();
      }
    },
    [mode]
  );

  const clockRunning =
    (mode === "daily" && dailyPhase === "playing") ||
    (mode === "time-attack" && taPhase === "playing");

  const {
    timeSec: clockSec,
    timeSecRef: clockSecRef,
    setClock,
    adjustClock,
  } = useGameClock({
    initialSeconds: mode === "daily" ? 0 : TIME_ATTACK_START_SEC,
    direction: mode === "daily" ? "up" : "down",
    running: clockRunning,
    onExpire: handleClockExpire,
    onWholeSecond: handleWholeSecond,
  });

  // Sync board when inspecting daily results
  useEffect(() => {
    if (mode !== "daily") return;
    const roundRes = dailyResults[dailyRoundIdx];
    const puzzle = dailyRounds[dailyRoundIdx].puzzle;
    if (dailyPhase === "round_end" && roundRes) {
      const pUci = roundRes.playedMoveUci ?? puzzle.bestHintMove;
      const mUci = roundRes.mateMoveUci ?? puzzle.bestHintMate;
      showSequenceOnBoard(puzzle, pUci, mUci, inspectStep);
    } else if (dailyPhase === "ready" || dailyPhase === "playing") {
      setBoardView({ fen: puzzle.fen, arrows: [], highlights: {} });
    }
  }, [
    mode,
    dailyPhase,
    dailyRoundIdx,
    dailyResults,
    dailyRounds,
    inspectStep,
    showSequenceOnBoard,
  ]);

  const startDailyRound = useCallback(
    (idx: number) => {
      clearAnimTimer();
      clearFlash();
      const cfg = dailyRounds[idx];
      setDailyRoundIdx(idx);
      setClock(0);
      setDailyWrongAttempts(0);
      setFeedback(null);
      if (idx !== dailyRoundIdx || dailyPhase !== "ready") {
        setPuzzleNonce((n) => n + 1);
      }
      setBoardView({ fen: cfg.puzzle.fen, arrows: [], highlights: {} });
      setDailyOverlayVisible(false);
      setDailyPhase("playing");
      trackEvent("daily_start", {
        mode: "daily",
        dateKey,
        meta: { roundIndex: idx },
      });
    },
    [
      clearAnimTimer,
      clearFlash,
      dailyRounds,
      dailyRoundIdx,
      dailyPhase,
      dateKey,
      setClock,
    ]
  );

  const inspectDailyRound = useCallback(
    (idx: number) => {
      if (!dailyCompleted && !dailyResults[idx]) return;
      clearAnimTimer();
      clearFlash();
      if (idx !== dailyRoundIdx) {
        setPuzzleNonce((n) => n + 1);
      }
      setDailyRoundIdx(idx);
      setDailyOverlayVisible(false);
      setDailyPhase("round_end");
      setInspectStep("mate");
      setFeedback(null);
    },
    [clearAnimTimer, clearFlash, dailyCompleted, dailyResults, dailyRoundIdx]
  );

  const takeNextTaPuzzle = useCallback(
    (solvedSoFar: number): Puzzle | null => {
      let nextPuzzle = taQueueRef.current.shift() ?? null;
      if (!nextPuzzle && taQueueRef.current.length === 0) {
        void enqueueTaBatch(solvedSoFar, 8);
        return null;
      }
      if (nextPuzzle) {
        seenIdsRef.current.add(nextPuzzle.id);
      }
      if (taQueueRef.current.length <= 4) {
        void enqueueTaBatch(solvedSoFar + taQueueRef.current.length, 8);
      }
      return nextPuzzle;
    },
    [enqueueTaBatch]
  );

  const startTimeAttack = useCallback(async () => {
    clearAnimTimer();
    clearFlash();
    lastTaRunIdRef.current = null;
    seenIdsRef.current = new Set();

    let first = taQueueRef.current.shift() ?? null;
    if (!first) {
      await enqueueTaBatch(0, 8);
      first = taQueueRef.current.shift() ?? null;
    }
    if (!first && taPuzzle) {
      first = taPuzzle;
    }
    if (!first) return;

    seenIdsRef.current.add(first.id);
    if (taQueueRef.current.length <= 4) {
      void enqueueTaBatch(taQueueRef.current.length, 8);
    }

    setTaPuzzle(first);
    setClock(TIME_ATTACK_START_SEC);
    setTaSolvedCount(0);
    setTaScore(0);
    setTaSolveTimes([]);
    setTaHardestSolved(null);
    setTaLastFeedback(null);
    setFeedback(null);
    setTaSummaryOpen(false);
    if (taPhase !== "ready") {
      setPuzzleNonce((n) => n + 1);
    }
    setBoardView({ fen: first.fen, arrows: [], highlights: {} });
    setTaPuzzleStartAt(performance.now());
    setTaPhase("playing");
    trackEvent("time_attack_start", {
      mode: "time-attack",
      dateKey,
    });
  }, [
    clearAnimTimer,
    clearFlash,
    dateKey,
    enqueueTaBatch,
    setClock,
    taPhase,
    taPuzzle,
  ]);

  const applyMode = useCallback(
    (nextMode: GameMode, pushHistory: boolean) => {
      if (nextMode === mode) return;
      clearAnimTimer();
      clearFlash();
      setDailyOverlayVisible(false);
      setFeedback(null);
      setPuzzleNonce((n) => n + 1);
      setMode(nextMode);
      if (pushHistory && typeof window !== "undefined") {
        const target = getPathForMode(nextMode);
        if (window.location.pathname !== target) {
          window.history.pushState(null, "", target);
        }
      }
      if (nextMode === "daily") {
        if (dailyCompleted || dailyResults[dailyRoundIdx]) {
          setDailyPhase("round_end");
        } else {
          const cfg = dailyRounds[dailyRoundIdx];
          setClock(0);
          setBoardView({ fen: cfg.puzzle.fen, arrows: [], highlights: {} });
          setDailyPhase("ready");
        }
      } else {
        if (taPhase === "playing" || taPhase === "animating") {
          setTaPhase("ready");
        }
        setClock(TIME_ATTACK_START_SEC);
        if (taPuzzle) {
          setBoardView({ fen: taPuzzle.fen, arrows: [], highlights: {} });
        }
      }
    },
    [
      mode,
      clearAnimTimer,
      clearFlash,
      dailyCompleted,
      dailyResults,
      dailyRoundIdx,
      dailyRounds,
      setClock,
      taPhase,
      taPuzzle,
    ]
  );

  const switchMode = useCallback(
    (nextMode: GameMode) => applyMode(nextMode, true),
    [applyMode]
  );

  useEffect(() => {
    if (didNormalizeUrlRef.current) return;
    didNormalizeUrlRef.current = true;
    const target = getPathForMode(mode);
    if (window.location.pathname !== target) {
      window.history.replaceState(null, "", target);
    }
  }, [mode]);

  useEffect(() => {
    const onPopState = () => {
      const nextMode = getModeFromPathname();
      applyMode(nextMode, false);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyMode]);

  const animateMateOnBoard = useCallback(
    (
      afterMateFen: string,
      mateFrom: Square,
      mateTo: Square,
      onMateLanded?: () => void,
      onDone?: () => void
    ) => {
      animTimeoutRef.current = window.setTimeout(() => {
        soundEngine.playCheckmate();
        setBoardView({
          fen: afterMateFen,
          arrows: [{ from: mateFrom, to: mateTo, color: MATE_ARROW_COLOR }],
          highlights: {
            [mateFrom]: MATE_FROM_HIGHLIGHT,
            [mateTo]: MATE_SQUARE_HIGHLIGHT,
          },
        });
        onMateLanded?.();
        if (onDone) {
          animTimeoutRef.current = window.setTimeout(onDone, 900);
        }
      }, 220);
    },
    []
  );

  const attemptMove = useCallback(
    (from: Square, to: Square, promotion: "q" | "r" | "b" | "n" = "q"): boolean => {
      if (mode === "daily" && dailyPhase !== "playing") return false;
      if (mode === "time-attack" && taPhase !== "playing") return false;

      const evalResult = evaluateBlunderMove(activePuzzle.fen, from, to, promotion);
      if (!evalResult.valid) return false;

      if (
        evalResult.isSolution &&
        evalResult.afterPlayerFen &&
        evalResult.afterMateFen &&
        evalResult.mateMove
      ) {
        soundEngine.playMove();
        const playerSan = evalResult.moveSan ?? "";
        const mateSan = evalResult.mateMove.san;
        const { from: mateFrom, to: mateTo, uci: mateUci } = evalResult.mateMove;

        setBoardView({
          fen: evalResult.afterPlayerFen,
          arrows: [],
          highlights: {
            [from]: MOVE_FROM_HIGHLIGHT,
            [to]: MOVE_TO_HIGHLIGHT,
          },
        });

        if (mode === "daily") {
          const cfg = dailyRounds[dailyRoundIdx];
          const timeUsed = Math.max(0.1, clockSecRef.current);
          const { elo: baseElo, tier } = calculateDailyRoundElo(
            timeUsed,
            cfg.maxElo
          );
          const elo = baseElo + dailyWrongAttempts * DAILY_WRONG_PENALTY_ELO;

          setFeedback({
            text: `${playerSan}?? → ${mateSan}`,
            tone: "good",
          });
          finalizeDailyRound({
            puzzleId: cfg.puzzle.id,
            solved: true,
            timeUsedSec: Number(timeUsed.toFixed(2)),
            elo,
            maxElo: cfg.maxElo,
            tier,
            wrongAttempts: dailyWrongAttempts,
            playedMoveUci: evalResult.moveUci,
            playedMoveSan: playerSan,
            mateMoveUci: mateUci,
            mateMoveSan: mateSan,
          });
          animateMateOnBoard(evalResult.afterMateFen, mateFrom, mateTo, () => {
            if (dailyRoundIdx < 4) {
              setDailyOverlayVisible(true);
            }
          });
        } else {
          const solveSec = Math.max(0.2, (performance.now() - taPuzzleStartAt) / 1000);
          const bonus = getTimeAttackBonus(activePuzzle.difficultyTier);
          const tier = getSpeedTier(solveSec);
          const points = Math.round(activePuzzle.difficultyRating / 10) + bonus * 10;
          const nextSolved = taSolvedCount + 1;

          setTaPhase("animating");
          setTaSolvedCount(nextSolved);
          setTaScore((s) => s + points);
          setTaSolveTimes((prev) => [...prev, solveSec]);
          setTaHardestSolved((prev) =>
            !prev || activePuzzle.difficultyRating > prev.difficultyRating
              ? activePuzzle
              : prev
          );
          adjustClock(bonus);
          triggerDelta(`+${bonus}s`, "good");
          setTaLastFeedback({ san: playerSan, mateSan, bonus });
          setFeedback({
            text: `${playerSan}?? → ${mateSan} (+${bonus}s)`,
            tone: "good",
          });

          animateMateOnBoard(
            evalResult.afterMateFen,
            mateFrom,
            mateTo,
            () => {
              triggerTierFlash({
                tier,
                headline: `+${bonus}s`,
                timeSec: solveSec,
                moveSummary: `${playerSan}?? → ${mateSan}`,
              });
            },
            () => {
              const nextPuzzle = takeNextTaPuzzle(nextSolved);
              if (nextPuzzle) {
                setPuzzleNonce((n) => n + 1);
                setTaPuzzle(nextPuzzle);
                setBoardView({ fen: nextPuzzle.fen, arrows: [], highlights: {} });
                setTaPuzzleStartAt(performance.now());
                setTaPhase("playing");
              } else {
                void enqueueTaBatch(nextSolved, 8).then(() => {
                  const fetched = takeNextTaPuzzle(nextSolved);
                  if (fetched) {
                    setPuzzleNonce((n) => n + 1);
                    setTaPuzzle(fetched);
                    setBoardView({
                      fen: fetched.fen,
                      arrows: [],
                      highlights: {},
                    });
                    setTaPuzzleStartAt(performance.now());
                    setTaPhase("playing");
                  }
                });
              }
            }
          );
        }
        return true;
      }

      // Wrong move (gentle feedback in Daily, small penalty in Time Attack)
      soundEngine.playWrong();
      setShakeKey((k) => k + 1);
      setFeedback({
        text: `${evalResult.moveSan ?? "Move"} - not M1`,
        tone: "bad",
      });

      if (mode === "daily") {
        setDailyWrongAttempts((w) => w + 1);
        setWrongMoveToast({
          id: Date.now() + Math.random(),
          text: `+${DAILY_WRONG_PENALTY_ELO} elo`,
        });
        triggerDelta(`+${DAILY_WRONG_PENALTY_ELO} elo`, "bad");
      } else {
        triggerDelta(`-${TA_WRONG_PENALTY_SEC}s`, "bad");
        const remaining = adjustClock(-TA_WRONG_PENALTY_SEC);
        if (remaining <= 0) {
          finalizeTimeAttack();
        }
      }
      return false;
    },
    [
      mode,
      dailyPhase,
      taPhase,
      activePuzzle,
      dailyRounds,
      dailyRoundIdx,
      clockSecRef,
      triggerDelta,
      finalizeDailyRound,
      dailyWrongAttempts,
      animateMateOnBoard,
      triggerTierFlash,
      taPuzzleStartAt,
      taSolvedCount,
      adjustClock,
      takeNextTaPuzzle,
      enqueueTaBatch,
      finalizeTimeAttack,
    ]
  );

  const skipDailyRound = useCallback(() => {
    if (mode !== "daily" || dailyPhase !== "playing") return;
    clearAnimTimer();
    clearFlash();
    const cfg = dailyRounds[dailyRoundIdx];
    const timeUsed = Math.max(0.1, clockSecRef.current);
    const seq = replayUciSequence(
      cfg.puzzle.fen,
      cfg.puzzle.bestHintMove,
      cfg.puzzle.bestHintMate
    );
    const hintSan =
      seq?.playerSan ?? formatUciAsSan(cfg.puzzle.fen, cfg.puzzle.bestHintMove);
    const mateSan = seq?.mateSan ?? cfg.puzzle.bestHintMate;

    setDailyPhase("animating");
    finalizeDailyRound(
      {
        puzzleId: cfg.puzzle.id,
        solved: false,
        timeUsedSec: Number(timeUsed.toFixed(2)),
        elo: dailyWrongAttempts * DAILY_WRONG_PENALTY_ELO,
        maxElo: cfg.maxElo,
        tier: "FOUND",
        wrongAttempts: dailyWrongAttempts,
        playedMoveUci: cfg.puzzle.bestHintMove,
        playedMoveSan: hintSan,
        mateMoveUci: cfg.puzzle.bestHintMate,
        mateMoveSan: mateSan,
      },
      { deferPhaseEnd: true, deferSummary: true }
    );
    trackEvent("daily_skip", {
      mode: "daily",
      dateKey,
      meta: { roundIndex: dailyRoundIdx },
    });

    if (!seq) {
      soundEngine.playWrong();
      setFeedback({
        text: `Skipped (${hintSan}?? was a blunder)`,
        tone: "neutral",
      });
      setDailyPhase("round_end");
      if (dailyRoundIdx < 4) {
        setDailyOverlayVisible(true);
      } else {
        setDailySummaryOpen(true);
      }
      return;
    }

    soundEngine.playMove();
    setFeedback({
      text: `Skipped: ${hintSan}??`,
      tone: "neutral",
    });
    setBoardView({
      fen: seq.afterPlayerFen,
      arrows: [
        { from: seq.playerFrom, to: seq.playerTo, color: HINT_ARROW_COLOR },
      ],
      highlights: {
        [seq.playerFrom]: MOVE_FROM_HIGHLIGHT,
        [seq.playerTo]: MOVE_TO_HIGHLIGHT,
      },
    });

    const isLastRound = dailyRoundIdx >= 4;
    animTimeoutRef.current = window.setTimeout(() => {
      soundEngine.playCheckmate();
      setFeedback({
        text: `Skipped (${hintSan}?? → ${mateSan})`,
        tone: "neutral",
      });
      setBoardView({
        fen: seq.afterMateFen,
        arrows: [
          { from: seq.mateFrom, to: seq.mateTo, color: MATE_ARROW_COLOR },
        ],
        highlights: {
          [seq.mateFrom]: MATE_FROM_HIGHLIGHT,
          [seq.mateTo]: MATE_SQUARE_HIGHLIGHT,
        },
      });

      animTimeoutRef.current = window.setTimeout(() => {
        animTimeoutRef.current = null;
        setInspectStep("mate");
        setDailyPhase("round_end");
        if (!isLastRound) {
          setDailyOverlayVisible(true);
        } else {
          setDailySummaryOpen(true);
        }
      }, 2500);
    }, 2500);
  }, [
    mode,
    dailyPhase,
    clearAnimTimer,
    clearFlash,
    dailyRounds,
    dailyRoundIdx,
    clockSecRef,
    finalizeDailyRound,
    dailyWrongAttempts,
    dateKey,
  ]);

  const skipTimeAttack = useCallback(() => {
    if (taPhase !== "playing") return;
    if (clockSecRef.current <= TA_SKIP_COST_SEC) {
      setClock(0);
      finalizeTimeAttack();
      return;
    }
    soundEngine.playWrong();
    adjustClock(-TA_SKIP_COST_SEC);
    triggerDelta(`-${TA_SKIP_COST_SEC}s`, "neutral");
    const hintSan = formatUciAsSan(activePuzzle.fen, activePuzzle.bestHintMove);
    const nextPuzzle = takeNextTaPuzzle(taSolvedCount);
    if (nextPuzzle) {
      setPuzzleNonce((n) => n + 1);
      setTaPuzzle(nextPuzzle);
      setBoardView({ fen: nextPuzzle.fen, arrows: [], highlights: {} });
      setTaPuzzleStartAt(performance.now());
      setFeedback({
        text: `Skipped (${hintSan}?? was a blunder)`,
        tone: "neutral",
      });
    } else {
      void enqueueTaBatch(taSolvedCount, 8).then(() => {
        const fetched = takeNextTaPuzzle(taSolvedCount);
        if (fetched) {
          setPuzzleNonce((n) => n + 1);
          setTaPuzzle(fetched);
          setBoardView({ fen: fetched.fen, arrows: [], highlights: {} });
          setTaPuzzleStartAt(performance.now());
          setFeedback({
            text: `Skipped (${hintSan}?? was a blunder)`,
            tone: "neutral",
          });
        }
      });
    }
  }, [
    taPhase,
    clockSecRef,
    setClock,
    finalizeTimeAttack,
    adjustClock,
    triggerDelta,
    activePuzzle,
    takeNextTaPuzzle,
    enqueueTaBatch,
    taSolvedCount,
  ]);

  // Keyboard shortcut: Space / Enter to start or advance
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen || dailySummaryOpen || taSummaryOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (e.code !== "Space" && e.code !== "Enter") return;

      if (mode === "daily") {
        if (dailyPhase === "ready") {
          e.preventDefault();
          startDailyRound(dailyRoundIdx);
        } else if (dailyPhase === "round_end" && !dailyCompleted && dailyRoundIdx < 4) {
          e.preventDefault();
          startDailyRound(dailyRoundIdx + 1);
        }
      } else if (mode === "time-attack" && taPhase === "ready") {
        e.preventDefault();
        startTimeAttack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    modalOpen,
    dailySummaryOpen,
    taSummaryOpen,
    mode,
    dailyPhase,
    dailyRoundIdx,
    dailyCompleted,
    taPhase,
    startDailyRound,
    startTimeAttack,
  ]);

  const syncLeaderboardName = useCallback(
    (name: string) => {
      if (lastTaRunIdRef.current) {
        updateTimeAttackRunPlayerName(lastTaRunIdRef.current, name);
      }
      void syncPlayerNameApi({
        deviceId: getDeviceId(),
        playerName: name,
        dateKey,
        lastTaRunId: lastTaRunIdRef.current ?? undefined,
      }).then((ok) => {
        if (ok) setLeaderboardVersion((v) => v + 1);
      });
    },
    [dateKey]
  );

  return {
    mode,
    switchMode,
    dateKey,
    dailyNumber,
    dailyRounds,
    dailyResults,
    dailyCompleted,
    dailyRoundIdx,
    dailyPhase,
    dailyOverlayVisible,
    dismissDailyOverlay: () => setDailyOverlayVisible(false),
    dailyWrongAttempts,
    dailyStreak,
    dailySummaryOpen,
    setDailySummaryOpen,
    startDailyRound,
    skipDailyRound,
    inspectDailyRound,
    taPhase,
    taPuzzle,
    taSolvedCount,
    taScore,
    taSolveTimes,
    taHardestSolved,
    taRecord,
    taSummaryOpen,
    setTaSummaryOpen,
    taLastFeedback,
    startTimeAttack,
    skipTimeAttack,
    syncLeaderboardName,
    leaderboardVersion,
    activePuzzle,
    puzzleNonce,
    boardView,
    inspectStep,
    setInspectStep,
    showSequenceOnBoard,
    shakeKey,
    feedback,
    deltaToast,
    wrongMoveToast,
    tierFlash,
    clockSec,
    attemptMove,
  };
}
