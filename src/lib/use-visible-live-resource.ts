import { useCallback, useEffect, useState } from 'react';
import type { AsyncResource, ReloadableResource } from './use-async-resource';
import type { Subscribe } from './use-live-resource';

interface Settled<T> {
  key: string;
  attempt: number;
  resource: AsyncResource<T>;
}

/**
 * Like `useLiveResource`, but only while the tab is visible: `subscribe` runs while the tab is visible and is
 * stopped when it goes to the background and when the screen goes away; it starts again on
 * return (the last data stays in the state meanwhile). A failed listener is over: `reload()` or
 * the next return starts it again. Pass `key = null` while the inputs are not known.
 */
export function useVisibleLiveResource<T>(
  key: string | null,
  subscribe: Subscribe<T>,
): ReloadableResource<T> {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    if (key === null) return undefined;
    let isCurrent = true;
    let stop: (() => void) | null = null;
    const settle = (resource: AsyncResource<T>) => {
      if (isCurrent) setSettled({ key, attempt, resource });
    };
    const end = () => {
      stop?.();
      stop = null;
    };
    const start = () => {
      if (stop) return;
      stop = subscribe(
        (data, origin) => settle({ status: 'ready', data, ...origin }),
        (error) => {
          stop = null;
          settle({ status: 'error', error });
        },
      );
    };
    const onVisibility = () => (document.visibilityState === 'visible' ? start() : end());
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      isCurrent = false;
      document.removeEventListener('visibilitychange', onVisibility);
      end();
    };
    // `subscribe` is deliberately left out, as `load` in `useAsyncResource`: only the key decides.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  if (key === null) return { status: 'idle', reload };
  const isFresh = settled !== null && settled.key === key && settled.attempt === attempt;
  return isFresh ? { ...settled.resource, reload } : { status: 'loading', reload };
}
