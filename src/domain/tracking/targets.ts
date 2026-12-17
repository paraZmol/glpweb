import type { Order } from '../orders/order';
import { isOnTheRoad, isWithDriver } from '../orders/status';
import type { ShiftStatus } from '../shifts/status';
import type { OrderTracking } from './order-tracking';
import type { DriverLocation, LocationState, TrackedPosition } from './position';

type CarriedOrder = Pick<Order, 'driverUid' | 'status'>;

const carries = (order: CarriedOrder | null, uid: string): order is CarriedOrder =>
  order !== null && order.driverUid === uid && isWithDriver(order.status);

/**
 * What the driver publishes as its state, or null when it must publish nothing (tracking-pwa §2:
 * only on a shift that is out). Carrying an order wins over the pause on the office map, which
 * shows the driver as busy; the customer's tracking never goes out on a pause
 * (`trackingKeyToPublish`).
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
 * The tracking key the driver publishes to (PLAN 6.1, §11 2026-12-16): the one it created when
 * it set out with the order (`OrderTracking`), only while the order is on the road (`onTheWay`,
 * `arrived`) and the shift is not paused. Null before it sets out, on pause, for an order of
 * another driver and for an order without tracking (phone orders, orders older than it).
 */
export function trackingKeyToPublish(
  shiftStatus: ShiftStatus | null,
  order: CarriedOrder | null,
  tracking: Pick<OrderTracking, 'key' | 'driverUid'> | null,
  uid: string,
): string | null {
  if (shiftStatus !== 'approved') return null;
  if (order === null || order.driverUid !== uid || !isOnTheRoad(order.status)) return null;
  return tracking !== null && tracking.driverUid === uid ? tracking.key : null;
}

/**
 * The position the customer may see for its order: read from the entry of the driver the order
 * names, and shown only while the order is on the road with that driver. Anything else (a driver
 * the order left, an order not yet out) is never shown.
 */
export function shownTracking(
  position: TrackedPosition | null,
  order: CarriedOrder,
): TrackedPosition | null {
  if (position === null || order.driverUid === null) return null;
  return position.driverUid === order.driverUid && isOnTheRoad(order.status) ? position : null;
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
