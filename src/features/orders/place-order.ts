import { listPublicCatalog } from '../../data/products-repo';
import { listPublicPromotions } from '../../data/promotions-repo';
import type { Product } from '../../domain/catalog/product';
import type { ContactDetails } from '../../domain/orders/contact';
import { PricesChangedError } from '../../domain/orders/errors';
import type { LineRequest } from '../../domain/orders/lines';
import type { Promotion } from '../../domain/pricing/promotion';
import { cartTotalCents } from './order-cart';
import { placeOrder } from './order-actions';

export interface OrderToPlace {
  distributorId: string;
  customerUid: string;
  maxCylinders: number;
  lines: readonly LineRequest[];
  contact: ContactDetails;
  /** What the customer saw as the total when asking: the order is never sent for another. */
  shownTotalCents: number;
}

/** What is on sale now and the promotions in force, read again. */
export interface Offer {
  products: Product[];
  promotions: Promotion[];
}

export type PlaceOutcome =
  | { kind: 'placed'; orderId: string }
  /** The catalogue or a promotion moved while the person was choosing: look again. */
  | ({ kind: 'changed' } & Offer);

interface Dependencies {
  readCatalog: (distributorId: string) => Promise<Product[]>;
  readPromotions: (distributorId: string, now: Date) => Promise<Promotion[]>;
  place: typeof placeOrder;
}

const LIVE: Dependencies = {
  readCatalog: listPublicCatalog,
  readPromotions: listPublicPromotions,
  place: placeOrder,
};

async function readOffer(distributorId: string, deps: Dependencies): Promise<Offer> {
  const [products, promotions] = await Promise.all([
    deps.readCatalog(distributorId),
    deps.readPromotions(distributorId, new Date()),
  ]);
  return { products, promotions };
}

/**
 * Sends an order, but only at the price the person saw. The catalogue and the promotions are read
 * again first (one read per product on sale and per promotion): if a line is no longer sold or
 * the total, promotions applied (PLAN 4.2), is not the one on screen, nothing is sent and the new
 * offer comes back, so the person decides again. The repository then prices the order inside its
 * transaction; if a promotion ran out in between (`PricesChangedError`), the same happens.
 */
export async function placeCheckedOrder(
  order: OrderToPlace,
  deps: Dependencies = LIVE,
): Promise<PlaceOutcome> {
  const offer = await readOffer(order.distributorId, deps);
  const total = cartTotalCents(order.lines, offer.products, order.maxCylinders, offer.promotions);
  if (total !== order.shownTotalCents) return { kind: 'changed', ...offer };
  try {
    const orderId = await deps.place({
      distributorId: order.distributorId,
      customerUid: order.customerUid,
      lines: order.lines,
      promotions: offer.promotions,
      shownTotalCents: order.shownTotalCents,
      ...order.contact,
    });
    return { kind: 'placed', orderId };
  } catch (error) {
    if (!(error instanceof PricesChangedError)) throw error;
    return { kind: 'changed', ...(await readOffer(order.distributorId, deps)) };
  }
}
