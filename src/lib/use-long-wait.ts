import { useEffect, useState } from 'react';

/**
 * True once `isWaiting` has lasted `afterMs` without an answer, and false again as soon as the
 * wait ends: for saying "this is taking longer than usual" instead of leaving a spinner alone.
 */
export function useLongWait(isWaiting: boolean, afterMs: number): boolean {
  const [isLong, setLong] = useState(false);

  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setTimeout(() => setLong(true), afterMs);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [isWaiting, afterMs]);

  return isWaiting && isLong;
}
