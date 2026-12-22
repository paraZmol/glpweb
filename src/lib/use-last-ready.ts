import { useState } from 'react';
import type { AsyncResource, ReloadableResource } from './use-async-resource';

interface Kept<T> {
  key: string | null;
  data: T;
}

/**
 * The data of `resource`, or the last data it had for the same `key` while it loads again after
 * `reload()`: a list refreshed after a change stays on screen instead of turning back into its
 * skeleton (motion-system §2). Another key (another distributor) never shows the old data. Null
 * until the first load arrives; `isRefreshing` is true while an old copy is on screen.
 */
export function useLastReady<T>(
  resource: AsyncResource<T>,
  key: string | null,
): { data: T | null; isRefreshing: boolean } {
  const [kept, setKept] = useState<Kept<T> | null>(null);
  if (resource.status === 'ready' && (kept?.key !== key || kept.data !== resource.data)) {
    // Adjusting state while rendering (React's documented pattern): no extra effect pass.
    setKept({ key, data: resource.data });
  }
  if (resource.status === 'ready') return { data: resource.data, isRefreshing: false };
  const old = kept?.key === key && resource.status === 'loading' ? kept.data : null;
  return { data: old, isRefreshing: old !== null };
}

/**
 * `useLastReady` for a part that takes the resource itself: while it loads again, the last copy
 * for the same `key` stands in as ready, so whatever the person had open on it (a question, the
 * focus) is not replaced by a skeleton.
 */
export function useKeptResource<T>(
  resource: ReloadableResource<T>,
  key: string | null,
): ReloadableResource<T> {
  const { data, isRefreshing } = useLastReady(resource, key);
  if (!isRefreshing || data === null) return resource;
  return { status: 'ready', data, reload: resource.reload };
}
