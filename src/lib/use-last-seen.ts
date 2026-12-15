import { useEffect, useState } from 'react';
import type { AsyncResource } from './use-async-resource';

interface Seen<T> {
  key: string | null;
  data: T;
  at: Date;
}

/**
 * The data of `resource` and the moment it was last read: while it loads again, or when the
 * new read fails (no connection), the last copy stays on screen. Another `key` never shows an
 * old copy. `data` is undefined until the first read of that key arrives.
 */
export function useLastSeen<T>(
  resource: AsyncResource<T>,
  key: string | null,
): { data: T | undefined; seenAt: Date | null } {
  const [seen, setSeen] = useState<Seen<T> | null>(null);
  const fresh = resource.status === 'ready' ? resource.data : undefined;
  useEffect(() => {
    // Writing down the moment a read arrived (the clock is outside React): not derivable in render.
    // oxlint-disable-next-line react/set-state-in-effect
    if (fresh !== undefined) setSeen({ key, data: fresh, at: new Date() });
  }, [fresh, key]);
  const kept = seen?.key === key ? seen : null;
  return { data: fresh !== undefined ? fresh : kept?.data, seenAt: kept?.at ?? null };
}
