import { useEffect, useState } from "react";

export function getMsUntilNextDaily(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const nextMidnight = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
  return Math.max(0, nextMidnight.getTime() - Date.now());
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0"
  )}:${String(seconds).padStart(2, "0")}`;
}

export function useNextDailyCountdown(dateKey: string, active = true) {
  const [remainingMs, setRemainingMs] = useState(() =>
    getMsUntilNextDaily(dateKey)
  );

  useEffect(() => {
    if (!active) return;
    setRemainingMs(getMsUntilNextDaily(dateKey));
    const id = window.setInterval(() => {
      setRemainingMs(getMsUntilNextDaily(dateKey));
    }, 500);
    return () => window.clearInterval(id);
  }, [dateKey, active]);

  const midnightReached = remainingMs <= 0;
  const formatted = midnightReached ? "00:00:00" : formatCountdown(remainingMs);

  return { remainingMs, midnightReached, formatted };
}
