import { MIN_SECONDS_BEFORE_DELIVERED } from './constants';

const MS_PER_SECOND = 1000;
const WAIT_MS = MIN_SECONDS_BEFORE_DELIVERED * MS_PER_SECOND;

/**
 * Whole seconds still to wait, at `now`, before an order whose wait started at `startedAt` may
 * be marked delivered (PLAN 5.4, user 2026-12-15): `MIN_SECONDS_BEFORE_DELIVERED` after the
 * start. 0 once the wait is over, and with no start (the order is not `arrived`: other checks
 * refuse it). Never more than the rule's wait: a `now` before the start counts as the start.
 * Rounded up, so the screen never shows 0 too early.
 */
export function deliveryWaitSecondsLeft(startedAt: Date | null, now: Date): number {
  if (startedAt === null) return 0;
  const waitedMs = Math.max(0, now.getTime() - startedAt.getTime());
  const leftMs = WAIT_MS - waitedMs;
  return leftMs > 0 ? Math.ceil(leftMs / MS_PER_SECOND) : 0;
}

/**
 * When the screen's wait starts, by the device's clock (field-tester, 2026-12-16). The stored
 * arrival is the server's time: a device behind it would add its gap to the 30 s, so the wait
 * never starts later than the moment this screen first saw the order (`seenAt`). A `tooSoon`
 * refusal (`refusedAt`, a device ahead of the server) starts it again from the refusal.
 */
export function deliveryWaitStart(
  arrivedAt: Date | null,
  seenAt: Date,
  refusedAt: Date | null,
): Date | null {
  if (arrivedAt === null) return null;
  const startMs = Math.min(arrivedAt.getTime(), seenAt.getTime());
  return new Date(Math.max(startMs, refusedAt?.getTime() ?? startMs));
}

/**
 * Whether the device's own clock already says "too soon" for "Entregado" (0 to 30 s after
 * `arrivedAt`). A clock that reads before the arrival runs behind the server's: the rules judge
 * with `request.time`, so it is not refused here.
 */
export function isDeliveryTooSoon(arrivedAt: Date | null, now: Date): boolean {
  if (arrivedAt === null) return false;
  const waitedMs = now.getTime() - arrivedAt.getTime();
  return waitedMs >= 0 && waitedMs < WAIT_MS;
}
