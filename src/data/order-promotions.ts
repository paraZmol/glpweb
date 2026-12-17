import { doc, increment } from 'firebase/firestore';
import type { Product } from '../domain/catalog/product';
import { PricesChangedError } from '../domain/orders/errors';
import type { LineRequest, OrderLine } from '../domain/orders/lines';
import { freezeLines } from '../domain/orders/pricer';
import type { Order } from '../domain/orders/order';
import {
  promotionPricer,
  type UnitsBack,
  unitsByPromotion,
  unitsToGiveBack,
} from '../domain/orders/promotion-pricer';
import { orderTotals } from '../domain/orders/totals';
import type { Promotion } from '../domain/pricing/promotion';
import { promotionConverter } from './converters';
import { firebaseCodeOf } from './errors';
import { db } from './firebase';
import { paths } from './paths';
import type { Transaction } from './orders-repo';

// The promotions an order takes (PLAN 4.2, user 2026-12-13), inside the transaction that creates
// it: priced with the promotions the person saw, each promotion it takes read again, and its
// `soldUnits` raised in the same request (the rules demand it: takenByOrder, promotionsTaken).
// `soldUnits` moves by increment(), never as the number read plus the units (PLAN §11,
// 2026-12-17): the rules judge the count against the one stored when the write arrives, so with a
// number read a moment before, everyone taking the same promotion at the same moment but the
// first was refused (permission-denied, never retried). With increment() the rules see the stored
// count plus these units, and a reading that went stale only makes the transaction run again.

export interface PricingRequest {
  lines: readonly LineRequest[];
  products: readonly Product[];
  /** The live promotions the person saw when the total was shown. */
  promotions: readonly Promotion[];
  /** The total on screen: the order is never written for another one. */
  shownTotalCents: number;
}

export interface PricedOrder {
  lines: OrderLine[];
  /** Each promotion the order takes, read now, with the units it adds to `soldUnits`. */
  taken: { promotion: Promotion; units: number }[];
}

/**
 * The promotion as it is now, or null when it is no longer there for this person: a customer may
 * read only published ones, so one switched off (or unpublished) meanwhile answers
 * permission-denied, which here means "not in force" (the total is priced without it).
 */
async function readPromotion(tx: Transaction, d: string, id: string): Promise<Promotion | null> {
  try {
    const found = await tx.get(doc(db, paths.promotion(d, id)).withConverter(promotionConverter));
    return found.exists() ? found.data() : null;
  } catch (error) {
    if (firebaseCodeOf(error) === 'permission-denied') return null;
    throw error;
  }
}

async function readPromotions(tx: Transaction, d: string, ids: readonly string[]) {
  const read = await Promise.all(ids.map((id) => readPromotion(tx, d, id)));
  return read.filter((promotion): promotion is Promotion => promotion !== null);
}

/**
 * Prices the lines at `at` with the promotions the person saw, reads again the ones it takes
 * (reads go before any write of the transaction) and prices again with them as they are now.
 * Throws `PricesChangedError` when that total is not the one shown (a promotion ended, ran out or
 * was switched off; a price moved). Cost: one read per promotion taken.
 */
export async function priceWithPromotions(
  tx: Transaction,
  d: string,
  request: PricingRequest,
  at: Date,
): Promise<PricedOrder> {
  const { lines: asked, products } = request;
  const first = freezeLines({
    lines: asked,
    products,
    at,
    pricer: promotionPricer(request.promotions),
  });
  const fresh = await readPromotions(tx, d, [...unitsByPromotion(first).keys()]);
  const lines = freezeLines({ lines: asked, products, at, pricer: promotionPricer(fresh) });
  const { totalCents } = orderTotals(lines);
  if (totalCents !== request.shownTotalCents) {
    throw new PricesChangedError(request.shownTotalCents, totalCents);
  }
  const units = unitsByPromotion(lines);
  const taken = fresh
    .filter((promotion) => units.has(promotion.id))
    .map((promotion) => ({ promotion, units: units.get(promotion.id) ?? 0 }));
  return { lines, taken };
}

/**
 * What the rules expect of each promotion the order takes: its units added to the count stored
 * when the write arrives (increment, see above), and the order named.
 */
export function writeTakenPromotions(
  tx: Transaction,
  d: string,
  orderId: string,
  taken: PricedOrder['taken'],
): void {
  for (const { promotion, units } of taken) {
    tx.update(doc(db, paths.promotion(d, promotion.id)), {
      soldUnits: increment(units),
      lastOrderId: orderId,
    });
  }
}

/**
 * The promotions a cancelled order gives its units back to (user 2026-12-13), read in the
 * transaction before any write: the ones this person can read, taken by this order. A customer
 * reads only published ones; the rules ask for the others only where nobody could take them.
 * Cost: one read per promotion of the lines.
 */
export async function readUnitsToGiveBack(
  tx: Transaction,
  d: string,
  order: Pick<Order, 'lines' | 'createdAt'>,
): Promise<UnitsBack[]> {
  const ids = [...unitsByPromotion(order.lines).keys()];
  return unitsToGiveBack(order, await readPromotions(tx, d, ids));
}

/**
 * What the rules expect of each promotion of a cancelled order: its units back from the count
 * stored when the write arrives (increment, see above), the order named.
 */
export function writeUnitsGivenBack(
  tx: Transaction,
  d: string,
  orderId: string,
  back: readonly UnitsBack[],
): void {
  for (const { promotion, units } of back) {
    tx.update(doc(db, paths.promotion(d, promotion.id)), {
      soldUnits: increment(-units),
      lastCancelledOrderId: orderId,
    });
  }
}
