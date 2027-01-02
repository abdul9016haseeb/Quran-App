import { useEffect, useRef, useState } from 'react';

/**
 * Returns the current time, refreshed on an interval.
 * Used for the prayer screen's local clock preview. This is device time,
 * not an API response.
 */
function getMinuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}

function getDayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function getClockKey(
  date: Date,
  minuteOnly: boolean,
  dayOnly: boolean,
): string | null {
  if (dayOnly) return getDayKey(date);
  if (minuteOnly) return getMinuteKey(date);
  return null;
}

export function useLiveClock(
  intervalMs = 1000,
  options?: { minuteOnly?: boolean; dayOnly?: boolean },
): Date {
  const [now, setNow] = useState(() => new Date());
  const minuteOnly = options?.minuteOnly ?? false;
  const dayOnly = options?.dayOnly ?? false;
  const lastKeyRef = useRef<string | null>(
    getClockKey(now, minuteOnly, dayOnly),
  );

  useEffect(() => {
    lastKeyRef.current = getClockKey(new Date(), minuteOnly, dayOnly);
    const timer = setInterval(() => {
      const next = new Date();
      if (dayOnly || minuteOnly) {
        const nextKey = getClockKey(next, minuteOnly, dayOnly);
        if (nextKey === lastKeyRef.current) {
          return;
        }
        lastKeyRef.current = nextKey;
      }
      setNow(next);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, minuteOnly, dayOnly]);

  return now;
}
