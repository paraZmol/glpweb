import { watchOpenShifts } from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import type { ReloadableResource } from '../../lib/use-async-resource';
import { useLiveResource } from '../../lib/use-live-resource';
import { usePageVisible } from '../../lib/use-page-visible';

/**
 * The open shifts (waiting, out, paused), kept up to date while the tab is visible: the board of
 * the central notices a request or a decision of somebody else by itself. One listener on the
 * filtered, limited query, closed when the tab hides or the screen leaves. Cost: up to 50 reads
 * (+1 by the rules) each time it starts, then one read per shift that enters, changes or leaves.
 * `reload()` listens again from scratch.
 */
export function useLiveOpenShifts(d: string | null): ReloadableResource<Shift[]> {
  const isVisible = usePageVisible();
  return useLiveResource(d && isVisible ? `liveOpenShifts:${d}` : null, (emit, fail) =>
    watchOpenShifts(d ?? '', emit, fail),
  );
}
