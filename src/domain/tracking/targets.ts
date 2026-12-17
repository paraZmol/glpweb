import type { Order } from '../orders/order';
import { isWithDriver } from '../orders/status';
import type { ShiftStatus } from '../shifts/status';
import type { DriverLocation, LocationState, TrackedPosition } from './position';

type CarriedOrder = Pick<Order, 'driverUid' | 'status'>;

const carries = (order: CarriedOrder | null, uid: string): order is CarriedOrder =>
  order !== null && order.driverUid === uid && isWithDriver(order.status);

/**
 * What the driver publishes as its state, or null when it must publish nothing (tracking-pwa §2:
 * only on a shift that is out). Carrying an order wins over the pause: the customer keeps
 * following the order the driver finishes first.
 */
export function locationStateOf(
  shiftStatus: ShiftStatus | null,
  order: CarriedOrder | null,
  uid: string,
): LocationState | null {
  if (shiftStatus !== 'approved' && shiftStatus !== 'paused') return null;
  if (carries(order, uid)) return 'busy';
  return shiftStatus === 'approved' ? 'free' : 'paused';
}

/**
 * The tracking key the driver publishes to: the one of the order it carries, read from its
 * contact (only readable while the order is with it). Null without such an order, and for an
 * order with no key (phone orders, orders older than the tracking).
 */
export function trackingKeyToPublish(
  order: CarriedOrder | null,
  contact: { trackingKey: string | null } | null,
  uid: string,
): string | null {
  if (!carries(order, uid) || contact === null) return null;
  return contact.trackingKey;
}

/**
 * The position the customer may see for its order: only the one of the driver the order names,
 * and only while the order is with that driver. Anything else under the key (a driver the order
 * left, a position someone else wrote) is never shown.
 */
export function shownTracking(
  position: TrackedPosition | null,
  order: CarriedOrder,
): TrackedPosition | null {
  if (position === null || order.driverUid === null) return null;
  return carries(order, position.driverUid) ? position : null;
}

/**
 * The positions a map of the office shows: only those of the drivers it knows (its active
 * members). Whoever holds the key could write an entry of its own; it is never drawn.
 */
export function visibleLocations(
  locations: readonly DriverLocation[],
  driverUids: ReadonlySet<string>,
): DriverLocation[] {
  return locations.filter((location) => driverUids.has(location.driverUid));
}
