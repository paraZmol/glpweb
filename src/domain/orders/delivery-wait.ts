import { MIN_SECONDS_BEFORE_DELIVERED } from './constants';

const MS_PER_SECOND = 1000;

/**
 * Whole seconds still to wait, at `now`, before an order that arrived at `arrivedAt` may be
 * marked delivered (PLAN 5.4, user 2026-12-15): `MIN_SECONDS_BEFORE_DELIVERED` after
 * "Ya llegué". 0 once the wait is over, and for an order with no arrival time (it is not
 * `arrived`: other checks refuse it). Rounded up, so the screen never shows 0 too early. The
 * rules hold the same with the server's clock (`request.time`): a device whose clock runs ahead
 * may still be refused for a moment.
 */
export function deliveryWaitSecondsLeft(arrivedAt: Date | null, now: Date): number {
  if (arrivedAt === null) return 0;
  const waitedMs = now.getTime() - arrivedAt.getTime();
  const leftMs = MIN_SECONDS_BEFORE_DELIVERED * MS_PER_SECOND - waitedMs;
  return leftMs > 0 ? Math.ceil(leftMs / MS_PER_SECOND) : 0;
}

/** Whether the wait after "Ya llegué" is over at `now`. */
export function mayMarkDelivered(arrivedAt: Date | null, now: Date): boolean {
  return deliveryWaitSecondsLeft(arrivedAt, now) === 0;
}
