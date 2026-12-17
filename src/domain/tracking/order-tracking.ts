import type { Order } from '../orders/order';
import type { OrderStatus } from '../orders/status';

/**
 * `/distributors/{d}/orderTracking/{orderId}` in Firestore (PLAN 6.1, §11 2026-12-16): the key
 * of the tracking of one app order in Realtime Database, `/orderTracking/{key}/{driverUid}`.
 * The driver creates it once, in the request that sets the order out (an order on the way is
 * never reassigned), and nobody rewrites it. Only its customer and that driver read it.
 */
export interface OrderTracking {
  orderId: string;
  key: string;
  driverUid: string;
  customerUid: string;
  /** When the driver set out, by the server's clock. */
  startedAt: Date;
}

/**
 * Whether this change of status creates the tracking key of the order: setting it out
 * (`→ onTheWay`) when the order has a customer to follow it (an app order; a phone order has
 * none).
 */
export function startsTracking(to: OrderStatus, order: Pick<Order, 'customerUid'>): boolean {
  return to === 'onTheWay' && order.customerUid !== null;
}
