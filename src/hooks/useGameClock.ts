import { useCallback, useEffect, useRef, useState } from "react";

interface UseGameClockOptions {
  initialSeconds: number;
  running: boolean;
  direction?: "down" | "up";
  onExpire?: () => void;
  onWholeSecond?: (currentWhole: number) => void;
}

export function useGameClock({
  initialSeconds,
  running,
  direction = "down",
  onExpire,
  onWholeSecond,
}: UseGameClockOptions) {
  const [timeSec, setTimeSec] = useState<number>(initialSeconds);
  const timeSecRef = useRef<number>(initialSeconds);
  const lastTickRef = useRef<number>(0);
  const lastWholeRef = useRef<number>(-1);

  const directionRef = useRef(direction);
  directionRef.current = direction;

  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  const onWholeSecondRef = useRef(onWholeSecond);
  onWholeSecondRef.current = onWholeSecond;

  const setClock = useCallback((seconds: number) => {
    const clamped = Math.max(0, seconds);
    timeSecRef.current = clamped;
    lastWholeRef.current = -1;
    setTimeSec(clamped);
  }, []);

  const adjustClock = useCallback((deltaSeconds: number): number => {
    const next = Math.max(0, timeSecRef.current + deltaSeconds);
    timeSecRef.current = next;
    setTimeSec(next);
    return next;
  }, []);

  useEffect(() => {
    if (!running) {
      lastWholeRef.current = -1;
      return;
    }

    lastTickRef.current = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;

      if (directionRef.current === "up") {
        const next = timeSecRef.current + dt;
        timeSecRef.current = next;
        setTimeSec(next);

        const whole = Math.floor(next);
        if (whole !== lastWholeRef.current) {
          lastWholeRef.current = whole;
          onWholeSecondRef.current?.(whole);
        }
        return;
      }

      const next = Math.max(0, timeSecRef.current - dt);
      timeSecRef.current = next;
      setTimeSec(next);

      if (next <= 0) {
        window.clearInterval(interval);
        onExpireRef.current?.();
        return;
      }

      const whole = Math.ceil(next);
      if (whole !== lastWholeRef.current) {
        lastWholeRef.current = whole;
        onWholeSecondRef.current?.(whole);
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [running]);

  return {
    timeSec,
    timeSecRef,
    setClock,
    adjustClock,
  };
}
