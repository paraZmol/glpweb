import * as handoverRepo from '../../data/order-handover-repo';
import * as ordersRepo from '../../data/orders-repo';
import type { Order } from '../../domain/orders/order';
import type { Payment } from '../../domain/orders/payment';
import { type CancelReason, CUSTOMER_CANCEL_REASON } from '../../domain/orders/reasons';
import type { OrderActor } from '../../domain/orders/transitions';

// Use cases of orders (PLAN 4.3) for the screens of 4.2, 4.4, 4.5 and 4.6. Each one goes through
// the repository, whose transaction runs the domain's guards against the order as it is now;
// the security rules check the same again. Errors: `OrderNotCreatedError`,
// `OrderTransitionError`, `OrderNotRatedError` (each with the domain's reason, see
// order-messages.ts), `OrderAlreadyTakenError`, `OrderChangedError`, `PermissionDeniedError`,
// `OfflineError`. Transactions do not work offline: these actions are refused, never queued.

export type { AppOrderRequest, PhoneOrderRequest } from '../../data/orders-repo';

/** The customer orders from the app. Returns the id of the order. */
export function placeOrder(request: ordersRepo.AppOrderRequest): Promise<string> {
  return ordersRepo.placeAppOrder(request);
}

/** The owner or the dispatcher takes an order by phone (PLAN 4.4). Returns its id. */
export function reserveOrderId(distributorId: string): string {
  return ordersRepo.reserveOrderId(distributorId);
}

export function takePhoneOrder(request: ordersRepo.PhoneOrderRequest): Promise<string> {
  return ordersRepo.takePhoneOrder(request);
}

/**
 * A driver on an approved shift takes a pending order for itself (PLAN 4.5): only free and
 * carrying the cylinders of the whole order. If another driver took it first,
 * `OrderAlreadyTakenError`.
 */
export function acceptOrder(d: string, order: Order, actor: OrderActor): Promise<void> {
  return handoverRepo.giveOrderToDriver({
    distributorId: d,
    orderId: order.id,
    actor,
    from: 'pending',
    driverUid: actor.uid,
  });
}

/**
 * The owner or the dispatcher gives a pending order to a driver, or an assigned one to another
 * driver in one write (reassigning needs `note`; user, 2026-10-16). Same conditions as
 * accepting: the driver's approved shift, free, with the cylinders of the whole order.
 */
export function assignDriver(
  d: string,
  order: Order,
  actor: OrderActor,
  driverUid: string,
  note?: string,
): Promise<void> {
  return handoverRepo.giveOrderToDriver({
    distributorId: d,
    orderId: order.id,
    actor,
    from: order.status === 'assigned' ? 'assigned' : 'pending',
    driverUid,
    ...(note === undefined ? {} : { note }),
  });
}

/** The owner or the dispatcher takes the driver off an assigned order, saying why. */
export function takeDriverOff(d: string, order: Order, actor: OrderActor, note: string) {
  return ordersRepo.changeOrderStatus({
    distributorId: d,
    orderId: order.id,
    actor,
    from: order.status,
    to: 'pending',
    note,
  });
}

/** The driver carrying it: `assigned → onTheWay` or `onTheWay → arrived`. */
export function advanceDelivery(
  d: string,
  order: Order,
  actor: OrderActor,
  to: 'onTheWay' | 'arrived',
): Promise<void> {
  return ordersRepo.changeOrderStatus({
    distributorId: d,
    orderId: order.id,
    actor,
    from: order.status,
    to,
  });
}

/** The driver hands it over and records how it was paid (`cashPayment` for cash). */
export function deliverOrder(d: string, order: Order, actor: OrderActor, payment: Payment) {
  return ordersRepo.changeOrderStatus({
    distributorId: d,
    orderId: order.id,
    actor,
    from: order.status,
    to: 'delivered',
    payment,
  });
}

/**
 * The owner or the dispatcher cancels an order in progress with a reason (`other` needs a note).
 * The note goes only to the log.
 */
export function cancelOrder(
  d: string,
  order: Order,
  actor: OrderActor,
  reason: CancelReason,
  note: string | null = null,
): Promise<void> {
  return ordersRepo.changeOrderStatus({
    distributorId: d,
    orderId: order.id,
    actor,
    from: order.status,
    to: 'cancelled',
    cancellation: { reason, note },
  });
}

/**
 * The customer cancels its own pending order; it records `customerRequest`. Goes through also
 * when the distributor is read-only (user, 2026-10-16).
 */
export function cancelMyOrder(
  d: string,
  order: Order,
  actor: OrderActor,
  note: string | null = null,
) {
  return cancelOrder(d, order, actor, CUSTOMER_CANCEL_REASON, note);
}

/** Its customer rates a delivered order, once, 1–5. */
export function rateOrder(d: string, order: Order, actor: OrderActor, rating: number) {
  return ordersRepo.rateOrder(d, order.id, actor, rating);
}
