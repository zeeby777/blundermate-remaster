import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Square } from "chess.js";
import type {
  DailyDayProgress,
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
  buildDailyChallenge,
  calculateDailyRoundElo,
  getDailyNumber,
  getLocalDateKey,
  getSpeedTier,
  getTimeAttackBonus,
  pickTimeAttackPuzzle,
} from "../engine/dailySelector";
import { soundEngine } from "../engine/sound";
import {
  computeDailyStreak,
  loadDailyStore,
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

export type DailyPhase = "ready" | "playing" | "round_end";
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

export function useBlunderGame(puzzles: Puzzle[], modalOpen: boolean) {
  const [mode, setMode] = useState<GameMode>(() => getModeFromPathname());

  // Daily setup
  const dateKey = useMemo(() => getLocalDateKey(), []);
  const dailyNumber = useMemo(() => getDailyNumber(dateKey), [dateKey]);
  const dailyRounds = useMemo(
    () => buildDailyChallenge(puzzles, dateKey),
    [puzzles, dateKey]
  );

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

  // Time Attack setup
  const seenIdsRef = useRef<Set<string>>(new Set());
  const [taPhase, setTaPhase] = useState<TimeAttackPhase>("ready");
  const [taPuzzle, setTaPuzzle] = useState<Puzzle>(() =>
    pickTimeAttackPuzzle(puzzles, seenIdsRef.current, 0)
  );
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
    fen:
      mode === "time-attack"
        ? taPuzzle.fen
        : dailyRounds[dailyRoundIdx].puzzle.fen,
    arrows: [],
    highlights: {},
  }));
  const [inspectStep, setInspectStep] = useState<InspectStep>("mate");
  const [puzzleNonce, setPuzzleNonce] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [deltaToast, setDeltaToast] = useState<DeltaToast | null>(null);
  const [tierFlash, setTierFlash] = useState<TierFlashData | null>(null);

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
    mode === "daily" ? dailyRounds[dailyRoundIdx].puzzle : taPuzzle;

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
    (result: DailyRoundResult) => {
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
          window.setTimeout(() => {
            setDailyOverlayVisible(false);
            setDailySummaryOpen(true);
          }, 1500);
        }
        return next;
      });
      setDailyPhase("round_end");
      setInspectStep("mate");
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
      lastTaRunIdRef.current = saveTimeAttackPeriodRun(dateKey, {
        solvedCount: taSolvedCount,
        score: taScore,
        avgSolveSec: avg,
      });
    }
    setTaRecord(updated);
    setTaSummaryOpen(true);
    setInspectStep("mate");
    showSequenceOnBoard(
      taPuzzle,
      taPuzzle.bestHintMove,
      taPuzzle.bestHintMate,
      "mate"
    );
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
    },
    [clearAnimTimer, clearFlash, dailyRounds, dailyRoundIdx, dailyPhase, setClock]
  );

  const inspectDailyRound = useCallback(
    (idx: number) => {
      if (!dailyCompleted && !dailyResults[idx]) return;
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
    [clearFlash, dailyCompleted, dailyResults, dailyRoundIdx]
  );

  const startTimeAttack = useCallback(() => {
    clearAnimTimer();
    clearFlash();
    lastTaRunIdRef.current = null;
    seenIdsRef.current = new Set();
    const first = pickTimeAttackPuzzle(puzzles, seenIdsRef.current, 0);
    seenIdsRef.current.add(first.id);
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
  }, [clearAnimTimer, clearFlash, puzzles, setClock, taPhase]);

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
        setBoardView({ fen: taPuzzle.fen, arrows: [], highlights: {} });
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
      taPuzzle.fen,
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
          const { elo, tier } = calculateDailyRoundElo(timeUsed, cfg.maxElo);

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
            setDailyOverlayVisible(true);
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
              const nextPuzzle = pickTimeAttackPuzzle(
                puzzles,
                seenIdsRef.current,
                nextSolved
              );
              seenIdsRef.current.add(nextPuzzle.id);
              setPuzzleNonce((n) => n + 1);
              setTaPuzzle(nextPuzzle);
              setBoardView({ fen: nextPuzzle.fen, arrows: [], highlights: {} });
              setTaPuzzleStartAt(performance.now());
              setTaPhase("playing");
            }
          );
        }
        return true;
      }

      // Wrong move (gentle feedback in Daily, small penalty in Time Attack)
      soundEngine.playWrong();
      setShakeKey((k) => k + 1);
      setFeedback({
        text: `${evalResult.moveSan ?? "Move"} — not M1`,
        tone: "bad",
      });

      if (mode === "daily") {
        setDailyWrongAttempts((w) => w + 1);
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
      puzzles,
      finalizeTimeAttack,
    ]
  );

  const skipDailyRound = useCallback(() => {
    if (mode !== "daily" || dailyPhase !== "playing") return;
    clearAnimTimer();
    clearFlash();
    soundEngine.playWrong();
    const cfg = dailyRounds[dailyRoundIdx];
    const timeUsed = Math.max(0.1, clockSecRef.current);
    const hintSan = formatUciAsSan(cfg.puzzle.fen, cfg.puzzle.bestHintMove);
    setFeedback({
      text: `Skipped (${hintSan}?? was a blunder)`,
      tone: "neutral",
    });
    finalizeDailyRound({
      puzzleId: cfg.puzzle.id,
      solved: false,
      timeUsedSec: Number(timeUsed.toFixed(2)),
      elo: 0,
      maxElo: cfg.maxElo,
      tier: "FOUND",
      wrongAttempts: dailyWrongAttempts,
    });
    setDailyOverlayVisible(true);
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
    const nextPuzzle = pickTimeAttackPuzzle(
      puzzles,
      seenIdsRef.current,
      taSolvedCount
    );
    seenIdsRef.current.add(nextPuzzle.id);
    setPuzzleNonce((n) => n + 1);
    setTaPuzzle(nextPuzzle);
    setBoardView({ fen: nextPuzzle.fen, arrows: [], highlights: {} });
    setTaPuzzleStartAt(performance.now());
    setFeedback({
      text: `Skipped (${hintSan}?? was a blunder)`,
      tone: "neutral",
    });
  }, [
    taPhase,
    clockSecRef,
    setClock,
    finalizeTimeAttack,
    adjustClock,
    triggerDelta,
    activePuzzle,
    puzzles,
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

  const reattributeLastTimeAttackRun = useCallback((name: string) => {
    if (lastTaRunIdRef.current) {
      updateTimeAttackRunPlayerName(lastTaRunIdRef.current, name);
    }
  }, []);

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
    reattributeLastTimeAttackRun,
    activePuzzle,
    puzzleNonce,
    boardView,
    inspectStep,
    setInspectStep,
    showSequenceOnBoard,
    shakeKey,
    feedback,
    deltaToast,
    tierFlash,
    clockSec,
    attemptMove,
  };
}
