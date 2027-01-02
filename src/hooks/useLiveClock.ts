import { useEffect, useRef, useState } from 'react';

/**
 * Returns the current time, refreshed on an interval.
 * Used for the prayer screen's local clock preview. This is device time,
 * not an API response.
 */
function getMinuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}

export function useLiveClock(
  intervalMs = 1000,
  options?: { minuteOnly?: boolean },
): Date {
  const [now, setNow] = useState(() => new Date());
  const minuteOnly = options?.minuteOnly ?? false;
  const lastMinuteKeyRef = useRef(getMinuteKey(now));

  useEffect(() => {
    const timer = setInterval(() => {
      const next = new Date();
      if (minuteOnly) {
        const nextKey = getMinuteKey(next);
        if (nextKey === lastMinuteKeyRef.current) {
          return;
        }
        lastMinuteKeyRef.current = nextKey;
      }
      setNow(next);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, minuteOnly]);

  return now;
}
