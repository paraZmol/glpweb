import { useEffect, useState } from 'react';

const SECOND_MS = 1000;

const secondsLeft = (targetMs: number | null, capSeconds: number): number =>
  targetMs === null
    ? 0
    : Math.min(capSeconds, Math.max(0, Math.ceil((targetMs - Date.now()) / SECOND_MS)));

/**
 * Whole seconds until `target`, renewed every second until 0 (0 for null). Never more than
 * `capSeconds`: a server time read on a device whose clock is behind cannot stretch the wait.
 */
export function useSecondsUntil(target: Date | null, capSeconds: number): number {
  const targetMs = target?.getTime() ?? null;
  const [left, setLeft] = useState(() => secondsLeft(targetMs, capSeconds));
  useEffect(() => {
    const tick = () => setLeft(secondsLeft(targetMs, capSeconds));
    tick();
    if (secondsLeft(targetMs, capSeconds) === 0) return undefined;
    const timer = setInterval(() => {
      tick();
      if (secondsLeft(targetMs, capSeconds) === 0) clearInterval(timer);
    }, SECOND_MS);
    return () => clearInterval(timer);
  }, [targetMs, capSeconds]);
  return left;
}
