import { isOnTheRoad, type OrderStatus } from '../../domain/orders/status';
import {
  isTrackingLeftBehind,
  leftUnderOldKey,
  orphanedLocations,
} from '../../domain/tracking/cleanup';
import type { OrderTracking } from '../../domain/tracking/order-tracking';
import type { DriverLocation } from '../../domain/tracking/position';

// Cleaning the live positions (PLAN 6.1, §11 2026-12-16). Realtime Database is loaded on demand
// (dynamic import), so a screen that only calls these does not carry it until it is needed.

/**
 * Right after the owner renewed the key of `d` (switching someone off, or by hand): removes
 * every position left under the old key that the rules let it remove (disconnected for more
 * than 2 min, or orphaned). Connected drivers move to the new key by themselves. Returns how many went. Throws what the network throws.
 */
export async function clearLeftUnderOldKey(d: string, oldKey: string): Promise<number> {
  const { readLocations, removeLocations } = await import('../../data/positions-repo');
  const left = leftUnderOldKey(await readLocations(d, oldKey), new Date());
  return removeLocations(
    d,
    oldKey,
    left.map((location) => location.driverUid),
  );
}

/**
 * For a map of the office when it opens: removes the orphaned positions among those it got
 * (`watchDistributorLocations`), apps that never closed their shift. `now` is the server's time
 * as this device estimates it (`watchServerTimeOffset`). Best effort; returns how many went.
 */
export async function clearOrphanedLocations(
  d: string,
  key: string,
  locations: readonly DriverLocation[],
  now: Date,
): Promise<number> {
  const orphaned = orphanedLocations(locations, now);
  if (orphaned.length === 0) return 0;
  const { removeLocations } = await import('../../data/positions-repo');
  return removeLocations(
    d,
    key,
    orphaned.map((location) => location.driverUid),
  );
}

/**
 * For the customer's screen of an order that is no longer on the road (delivered, cancelled):
 * removes the tracking entry the driver's app left behind once it is orphaned (12 h), so no
 * position of the driver stays stored for nothing (§9, point c). Call it once when that screen
 * opens, with the order's `OrderTracking` (`watchOrderTrackingKey`); it connects to Realtime
 * Database only then and only if the order is off the road. `now` is the server's time as this
 * device estimates it. Returns whether it removed one. Throws what the network throws.
 */
export async function clearOrphanedTracking(
  order: { status: OrderStatus },
  tracking: Pick<OrderTracking, 'key' | 'driverUid'>,
  now: Date,
): Promise<boolean> {
  if (isOnTheRoad(order.status)) return false;
  const { readOrderTracking, removeOrderTracking } = await import('../../data/positions-repo');
  const where = { trackingKey: tracking.key, driverUid: tracking.driverUid };
  if (!isTrackingLeftBehind(order.status, await readOrderTracking(where), now)) return false;
  await removeOrderTracking(where);
  return true;
}
