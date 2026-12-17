import type { OrderLine } from '../orders/lines';
import type { Order } from '../orders/order';
import { PAYMENT_METHODS, type PaymentMethod } from '../orders/payment';
import { loadLeft } from './load';
import type { Load, Shift } from './shift';
import { deliveredByProduct } from './sold-load';

/** A delivered order of the shift, as far as the tally needs it. */
export type TalliedOrder = Pick<Order, 'payment'> & {
  lines: readonly Pick<OrderLine, 'productId' | 'quantity' | 'saleMode'>[];
};

/**
 * The driver's "cuadre" of a shift (glp-domain §4, PLAN 5.5): what it went out with, what it
 * delivered, what it still has, the empties it should bring back, what it collected by method and
 * the cash it hands over (Yape and Plin are already in the distributor's account).
 */
export interface ShiftTally {
  /** The approved load. */
  leftWith: Load;
  /** Full cylinders delivered, by product (the shift's counter when it has one). */
  delivered: Load;
  /** Full cylinders it should still carry: approved − delivered. */
  stillHas: Load;
  /** Empty cylinders it should bring back: one per refill unit delivered (glp-domain §5b). */
  emptiesExpected: Load;
  /** Money collected, by method, in cents. */
  collectedCents: Readonly<Record<PaymentMethod, number>>;
  /** Cash only: what it hands over to the owner. */
  cashToHandOverCents: number;
  deliveredOrders: number;
}

function refillUnitsByProduct(orders: readonly TalliedOrder[]): Record<string, number> {
  const empties: Record<string, number> = {};
  for (const line of orders.flatMap((order) => order.lines)) {
    if (line.saleMode !== 'refill') continue;
    empties[line.productId] = (empties[line.productId] ?? 0) + line.quantity;
  }
  return empties;
}

function collectedByMethod(orders: readonly TalliedOrder[]): Record<PaymentMethod, number> {
  const collected = Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0])) as Record<
    PaymentMethod,
    number
  >;
  for (const { payment } of orders) {
    if (payment) collected[payment.method] += payment.amountCents;
  }
  return collected;
}

/**
 * The tally of a shift from its approved load and the orders it delivered (the app reads them
 * with a limit, page by page: `isTallyComplete` says whether they are all there). Pure: the
 * driver's screen and the owner's settlement compute the same numbers.
 */
export function shiftTally(
  shift: Pick<Shift, 'approvedLoad' | 'soldLoad'>,
  delivered: readonly TalliedOrder[],
): ShiftTally {
  const leftWith = shift.approvedLoad ?? {};
  const deliveredLoad = deliveredByProduct(
    shift.soldLoad,
    delivered.flatMap((order) => order.lines),
  );
  const collectedCents = collectedByMethod(delivered);
  return {
    leftWith,
    delivered: deliveredLoad,
    stillHas: loadLeft(leftWith, deliveredLoad),
    emptiesExpected: refillUnitsByProduct(delivered),
    collectedCents,
    cashToHandOverCents: collectedCents.cash,
    deliveredOrders: delivered.length,
  };
}

/**
 * Whether the delivered orders read add up to the shift's counter: when they do not, a page is
 * missing (or the shift is older than its counter: then there is nothing to compare with).
 */
export function isTallyComplete(
  soldLoad: Load | null,
  delivered: readonly Pick<TalliedOrder, 'lines'>[],
): boolean {
  if (soldLoad === null) return true;
  const counted = deliveredByProduct(
    null,
    delivered.flatMap((order) => order.lines),
  );
  const products = new Set([...Object.keys(soldLoad), ...Object.keys(counted)]);
  return [...products].every(
    (productId) => (soldLoad[productId] ?? 0) === (counted[productId] ?? 0),
  );
}
