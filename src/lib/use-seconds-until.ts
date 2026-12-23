import { useEffect, useState } from 'react';

const SECOND_MS = 1000;

/**
 * When the count ends: `target`, but never more than `capSeconds` from now. A server time read on
 * a device whose clock is behind cannot stretch the wait, nor hold it still: it counts down from
 * the moment it is seen.
 */
const deadlineOf = (targetMs: number | null, capSeconds: number): number | null =>
  targetMs === null ? null : Math.min(targetMs, Date.now() + capSeconds * SECOND_MS);

const secondsTo = (deadlineMs: number | null): number =>
  deadlineMs === null ? 0 : Math.max(0, Math.ceil((deadlineMs - Date.now()) / SECOND_MS));

/** Whole seconds until `target` (at most `capSeconds`), renewed every second until 0 (0 for null). */
export function useSecondsUntil(target: Date | null, capSeconds: number): number {
  const targetMs = target?.getTime() ?? null;
  const [left, setLeft] = useState(() => secondsTo(deadlineOf(targetMs, capSeconds)));
  useEffect(() => {
    const deadline = deadlineOf(targetMs, capSeconds);
    const tick = () => setLeft(secondsTo(deadline));
    tick();
    if (secondsTo(deadline) === 0) return undefined;
    const timer = setInterval(() => {
      tick();
      if (secondsTo(deadline) === 0) clearInterval(timer);
    }, SECOND_MS);
    return () => clearInterval(timer);
  }, [targetMs, capSeconds]);
  return left;
}
