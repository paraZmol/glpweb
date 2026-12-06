import { useEffect, useRef, useState } from 'react';
import {
  latestShiftOf,
  listDriverShifts,
  listOpenShifts,
  watchShift,
} from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';
import { useVisibleLiveResource } from '../../lib/use-visible-live-resource';
import { type DecisionNotice, decisionNotice, isAwaitingDecision } from './shift-decision';

// Shifts (PLAN 5.1–5.2). Not live (but for the driver's own shift while it waits): read when the screen opens and each time the person comes back
// to it; call `reload()` after a write. Pass null while the distributor or the account is not
// known. `PermissionDeniedError` for an account that may not read them.

/**
 * The driver's latest shift there (open or over), or null when it never opened one: the driver
 * itself, or the office looking at a driver. While it waits for approval (`requested`) and the
 * tab is visible, its document is listened to, so the answer of the office arrives by itself
 * (user 2026-12-06); the listener stops when the shift changes state, when the tab hides and
 * when the screen leaves, and starts again (one read) on return. Any other state is read once,
 * with a read again on each return. `onDecision` runs when a shift seen waiting turns out
 * approved or rejected, however the answer arrived (the listener or "Actualizar").
 * Cost: 2 reads (+1 by the rules for the office); a driver waiting adds 1 per start of the
 * listener and 1 per change: about 4-5 reads per wait.
 */
export function useLatestShift(
  d: string | null,
  driverUid: string | null,
  onDecision?: (notice: DecisionNotice) => void,
): ReloadableResource<Shift | null> {
  const key = d && driverUid && `latestShift:${d}:${driverUid}`;
  const base = useAsyncResource(key, () => latestShiftOf(d ?? '', driverUid ?? ''));
  const baseShift = base.status === 'ready' ? base.data : undefined;
  // What the listener saw, valid only for the read it followed: a newer read wins.
  const [followed, setFollowed] = useState<{ from: Shift; shift: Shift } | null>(null);
  const latestBase = useRef(baseShift);
  const latestOnDecision = useRef(onDecision);
  const previous = useRef<Shift | null | undefined>(undefined);
  const current = baseShift && followed && followed.from === baseShift ? followed.shift : baseShift;
  const waiting = isAwaitingDecision(current) ? current : null;

  useEffect(() => {
    latestBase.current = baseShift;
    latestOnDecision.current = onDecision;
  });
  useEffect(() => {
    const notice = decisionNotice(previous.current, current);
    previous.current = current;
    if (notice) latestOnDecision.current?.(notice);
  }, [current]);

  useVisibleLiveResource(d && waiting ? `followShift:${d}:${waiting.id}` : null, (emit, fail) =>
    watchShift(
      d ?? '',
      waiting?.id ?? '',
      (shift) => {
        const from = latestBase.current;
        if (shift && from) setFollowed({ from, shift });
        emit(shift);
      },
      fail,
    ),
  );
  // Waiting, the listener already refreshes on return; a second read there would be paid twice.
  useRefreshOnReturn(base.reload, key !== null && waiting === null);
  if (base.status === 'ready' && current !== baseShift) return { ...base, data: current ?? null };
  return base;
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
