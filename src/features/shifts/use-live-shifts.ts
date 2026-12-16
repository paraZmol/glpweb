import { watchOpenShifts } from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import { isShiftOpen } from '../../domain/shifts/status';
import type { ReloadableResource } from '../../lib/use-async-resource';
import { useLiveResource } from '../../lib/use-live-resource';
import { usePageVisible } from '../../lib/use-page-visible';
import type { DecisionNotice } from './shift-decision';
import { useFollowedLatestShift } from './use-followed-shift';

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

/** Waiting, out, paused or waiting to be settled: what the office may still change. */
function isOpenShift(shift: Shift | null | undefined): shift is Shift {
  return !!shift && isShiftOpen(shift.status);
}

/**
 * The driver's own latest shift, kept up to date while it is open (PLAN §11, 2026-12-16): a
 * pause or resume by the office, its approval or rejection, the settlement, reach the driver's
 * home by themselves. Like `useLatestShift`, but listening in every open state instead of only
 * while it waits; once it is closed or rejected the listener stops and the shift is read again
 * on each return. One listener on one document, only while the tab is visible. Cost: 2 reads to
 * start (pointer and shift), then while open 1 per start of the listener (each return) and 1 per
 * change of the shift (each order taken or delivered moves it too).
 */
export function useLiveOwnShift(
  d: string | null,
  driverUid: string | null,
  onDecision?: (notice: DecisionNotice) => void,
): ReloadableResource<Shift | null> {
  return useFollowedLatestShift({
    d,
    driverUid,
    isFollowed: isOpenShift,
    label: 'liveOwnShift',
    onDecision,
  });
}
