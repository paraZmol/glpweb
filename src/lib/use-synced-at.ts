import { useState } from 'react';

/**
 * The last moment `now` was seen while `isSynced`: "Actualizado 3:30 p. m." for a screen that
 * listens live. While it is in sync the time follows the clock (a listener that is open is
 * current even when nothing changed); once it is not (no connection, tab hidden) the time
 * stays where it was, which is what the person is looking at.
 */
export function useSyncedAt(isSynced: boolean, now: Date): Date | null {
  const [at, setAt] = useState<Date | null>(null);
  if (isSynced && at?.getTime() !== now.getTime()) {
    // Adjusting state while rendering (React's documented pattern): no extra effect pass.
    setAt(now);
  }
  return at;
}
