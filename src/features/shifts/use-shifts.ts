import { latestShiftOf, listDriverShifts, listOpenShifts } from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';

// Shifts (PLAN 5.1–5.2). Not live: read when the screen opens and each time the person comes back
// to it; call `reload()` after a write. Pass null while the distributor or the account is not
// known. `PermissionDeniedError` for an account that may not read them.

/**
 * The driver's latest shift there (open or over), or null when it never opened one: the driver
 * itself, or the office looking at a driver. Cost: 2 reads (+1 by the rules for the office).
 */
export function useLatestShift(
  d: string | null,
  driverUid: string | null,
): ReloadableResource<Shift | null> {
  const key = d && driverUid && `latestShift:${d}:${driverUid}`;
  const shift = useAsyncResource(key, () => latestShiftOf(d ?? '', driverUid ?? ''));
  useRefreshOnReturn(shift.reload, key !== null);
  return shift;
}

/**
 * The shifts still open (waiting for approval, out, paused), newest first: the office's list.
 * Cost: one read per shift (up to 50) plus 1 by the rules.
 */
export function useOpenShifts(d: string | null): ReloadableResource<Shift[]> {
  const shifts = useAsyncResource(d && `openShifts:${d}`, () => listOpenShifts(d ?? ''));
  useRefreshOnReturn(shifts.reload, d !== null);
  return shifts;
}

/** A driver's own shifts, newest first (its history). Cost: one read per shift, plus 1. */
export function useDriverShifts(
  d: string | null,
  driverUid: string | null,
): ReloadableResource<Shift[]> {
  const key = d && driverUid && `driverShifts:${d}:${driverUid}`;
  const shifts = useAsyncResource(key, () => listDriverShifts(d ?? '', driverUid ?? ''));
  useRefreshOnReturn(shifts.reload, key !== null);
  return shifts;
}
