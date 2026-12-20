import { useEffect, useRef, useState } from 'react';
import { latestShiftOf, watchShift } from '../../data/shifts-repo';
import type { Shift } from '../../domain/shifts/shift';
import { armSound } from '../../lib/attention';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';
import { useVisibleLiveResource } from '../../lib/use-visible-live-resource';
import { type DecisionNotice, decisionNotice } from './shift-decision';

export interface ShiftFollowing {
  d: string | null;
  driverUid: string | null;
  /** While it holds for the shift on screen, its document is listened to. */
  isFollowed: (shift: Shift | null | undefined) => shift is Shift;
  /** Names the read and the listener (two hooks of one screen never share them). */
  label: string;
  onDecision?: (notice: DecisionNotice) => void;
}

/**
 * The driver's latest shift, read once and then listened to (one document, only while the tab is
 * visible) for as long as `isFollowed` holds; read again on each return when it does not. The
 * listener stops when the shift leaves that state, when the tab hides and when the screen
 * leaves, and starts again (one read) on return. `onDecision` runs when a shift seen waiting
 * turns out approved or rejected, however the answer arrived. Behind `useLiveOwnShift`.
 */
export function useFollowedLatestShift(
  following: ShiftFollowing,
): ReloadableResource<Shift | null> {
  const { d, driverUid, isFollowed, label, onDecision } = following;
  const key = d && driverUid && `${label}:${d}:${driverUid}`;
  const base = useAsyncResource(key, () => latestShiftOf(d ?? '', driverUid ?? ''));
  const baseShift = base.status === 'ready' ? base.data : undefined;
  // What the listener saw, valid only for the read it followed: a newer read wins.
  const [followed, setFollowed] = useState<{ from: Shift; shift: Shift } | null>(null);
  const latestBase = useRef(baseShift);
  const latestOnDecision = useRef(onDecision);
  const previous = useRef<Shift | null | undefined>(undefined);
  const current = baseShift && followed && followed.from === baseShift ? followed.shift : baseShift;
  const live = isFollowed(current) ? current : null;

  // The answer of the office is told with a sound (PLAN 7.4).
  useEffect(armSound, []);
  useEffect(() => {
    latestBase.current = baseShift;
    latestOnDecision.current = onDecision;
  });
  useEffect(() => {
    const notice = decisionNotice(previous.current, current);
    previous.current = current;
    if (notice) latestOnDecision.current?.(notice);
  }, [current]);

  useVisibleLiveResource(d && live ? `${label}Live:${d}:${live.id}` : null, (emit, fail) =>
    watchShift(
      d ?? '',
      live?.id ?? '',
      (shift) => {
        const from = latestBase.current;
        if (shift && from) setFollowed({ from, shift });
        emit(shift);
      },
      fail,
    ),
  );
  // Followed, the listener already refreshes on return; a second read there would be paid twice.
  useRefreshOnReturn(base.reload, key !== null && live === null);
  if (base.status === 'ready' && current !== baseShift) return { ...base, data: current ?? null };
  return base;
}
