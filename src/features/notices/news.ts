import type { Order } from '../../domain/orders/order';
import { CUSTOMER_CANCEL_REASON } from '../../domain/orders/reasons';
import type { Load, Shift } from '../../domain/shifts/shift';
import { acceptShortage } from '../orders/accept-shortage';
import { isAwaitingDecision } from '../shifts/shift-decision';

// What deserves a sound (PLAN 7.4). Pure: the hooks feed it only answers the server confirmed.

/**
 * Compares a list with every id seen so far. The first list (`seen` null) is never news. What
 * was seen stays seen, so an item that leaves and comes back (the network, the office taking a
 * driver off) is not told twice. `isNews` says which of the new ones are worth telling.
 */
export function spotNews<T extends { id: string }>(
  seen: ReadonlySet<string> | null,
  items: readonly T[],
  isNews: (item: T) => boolean,
): { seen: ReadonlySet<string>; count: number; ids: readonly string[] } {
  const ids = seen
    ? items.filter((item) => !seen.has(item.id) && isNews(item)).map((item) => item.id)
    : [];
  const all = new Set([...(seen ?? []), ...items.map((item) => item.id)]);
  return { seen: all, count: ids.length, ids };
}

/**
 * How many of the news `ids` are still news in the list as it is now: a notice held back (the
 * receipt of a delivery stays first) is told only of the orders still there to take, never of
 * one cancelled or taken by somebody else meanwhile.
 */
export function stillNews<T extends { id: string }>(
  ids: Iterable<string>,
  items: readonly T[],
  isNews: (item: T) => boolean,
): number {
  const wanted = new Set(ids);
  return items.filter((item) => wanted.has(item.id) && isNews(item)).length;
}

/** An order that waits for a driver and that somebody else made (not the call `uid` took). */
export function isOrderNews(order: Order, uid: string): boolean {
  return order.status === 'pending' && order.createdBy !== uid;
}

/**
 * An order worth telling a driver: one it may take now and its load can cover. What it cannot
 * carry stays on the list without a sound (user, 2026-12-20).
 */
export function isOfferNews(
  order: Order,
  uid: string,
  driver: { canAccept: boolean; approvedLoad: Load | null },
): boolean {
  return (
    driver.canAccept &&
    isOrderNews(order, uid) &&
    acceptShortage(order.lines, driver.approvedLoad).length === 0
  );
}

/** A departure of somebody else that waits for the office. */
export function isShiftNews(shift: Shift, uid: string): boolean {
  return isAwaitingDecision(shift) && shift.driverUid !== uid;
}

/** Whether the order `uid` follows moved by somebody else's hand: its own cancelling is not news. */
export function isStatusNews(before: Order | null, after: Order | null, uid: string): boolean {
  if (!before || !after || before.id !== after.id || after.customerUid !== uid) return false;
  if (after.cancellation?.reason === CUSTOMER_CANCEL_REASON) return false;
  return before.status !== after.status;
}

/** What a driver had in hand at the last answer; `orderId` is null with nothing. */
export interface InHand {
  orderId: string | null;
}

/**
 * Whether the order now in hand was given by the office: it was not there before and it is not
 * the one the driver accepted itself (`acceptedId`). The first answer (`before` null) is never news.
 */
export function isAssignedNews(
  before: InHand | null,
  now: InHand,
  acceptedId: string | null,
): boolean {
  if (before === null || now.orderId === null) return false;
  return now.orderId !== before.orderId && now.orderId !== acceptedId;
}

export const ASSIGNED_TEXT = 'La central te asignó un pedido.';

// Other words than the notice of the orders held back ("Hay 1 pedido nuevo."): never both at once.
export const arrivedOrdersText = (count: number) =>
  count === 1 ? 'Entró un pedido nuevo.' : `Entraron ${count} pedidos nuevos.`;

export const arrivedShiftsText = (count: number) =>
  count === 1 ? 'Hay una salida nueva por aprobar.' : `Hay ${count} salidas nuevas por aprobar.`;
