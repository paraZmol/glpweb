import { useEffect, useState } from 'react';

const TICK_MS = 30_000;

/**
 * The current moment, renewed every half minute: for ages and countdowns that read "12 min" and
 * must not stay frozen on a screen that is left open all day.
 */
export function useNow(tickMs = TICK_MS): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);
  return now;
}
