import { useEffect, useState } from 'react';
import { pauseWaitMs } from '../../domain/shifts/lifecycle';

const SECOND_MS = 1000;

/** Whole seconds still to wait, from the later of the shift's last change and a refusal. */
function secondsLeft(changedMs: number | null, now: Date): number {
  if (changedMs === null) return 0;
  return Math.ceil(pauseWaitMs(new Date(changedMs), now) / SECOND_MS);
}

/**
 * Seconds before the shift may be paused or resumed (`PAUSE_TOGGLE_MIN_SECONDS` since its last
 * change, security review 2026-12-15), renewed every second until 0: the button waits instead of
 * being refused. `refusedAt` restarts the wait from a `tooSoon` refusal, for a device whose clock
 * runs behind the server's.
 */
export function usePauseWait(updatedAt: Date | null, refusedAt: Date | null = null): number {
  const changedMs = Math.max(updatedAt?.getTime() ?? 0, refusedAt?.getTime() ?? 0) || null;
  const [left, setLeft] = useState(() => secondsLeft(changedMs, new Date()));
  useEffect(() => {
    const tick = () => setLeft(secondsLeft(changedMs, new Date()));
    tick();
    if (secondsLeft(changedMs, new Date()) === 0) return undefined;
    const timer = setInterval(() => {
      tick();
      if (secondsLeft(changedMs, new Date()) === 0) clearInterval(timer);
    }, SECOND_MS);
    return () => clearInterval(timer);
  }, [changedMs]);
  return left;
}
