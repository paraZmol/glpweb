import { getShift } from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';

/**
 * One shift of the distributor, for the office's page of that shift (PLAN 5.5): null when there
 * is none with that id. Read when the page opens and each time the person comes back to it; call
 * `reload()` after a write (the settlement closes it). The owner and the dispatcher only; anybody
 * else gets `PermissionDeniedError`. Cost: 1 read, plus 1 by the rules.
 */
export function useShift(
  d: string | null,
  shiftId: string | null,
): ReloadableResource<Shift | null> {
  const key = d && shiftId && `shift:${d}:${shiftId}`;
  const shift = useAsyncResource(key, () => getShift(d ?? '', shiftId ?? ''));
  useRefreshOnReturn(shift.reload, key !== null);
  return shift;
}
