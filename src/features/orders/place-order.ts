import { listPublicCatalog } from '../../data/products-repo';
import type { Product } from '../../domain/catalog/product';
import type { ContactDetails } from '../../domain/orders/contact';
import type { LineRequest } from '../../domain/orders/lines';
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

export type PlaceOutcome =
  | { kind: 'placed'; orderId: string }
  /** The catalogue moved while the person was choosing: what is on sale now, to look again. */
  | { kind: 'changed'; products: Product[] };

interface Dependencies {
  readCatalog: (distributorId: string) => Promise<Product[]>;
  place: typeof placeOrder;
}

const LIVE: Dependencies = { readCatalog: listPublicCatalog, place: placeOrder };

/**
 * Sends an order, but only at the price the person saw. The catalogue is read again first
 * (one read per product on sale): if a line is no longer sold or the total is not the one on
 * screen, nothing is sent and the new catalogue comes back, so the person decides again. The
 * repository then prices the order inside its transaction.
 */
export async function placeCheckedOrder(
  order: OrderToPlace,
  { readCatalog, place }: Dependencies = LIVE,
): Promise<PlaceOutcome> {
  const products = await readCatalog(order.distributorId);
  const total = cartTotalCents(order.lines, products, order.maxCylinders);
  if (total !== order.shownTotalCents) return { kind: 'changed', products };
  const orderId = await place({
    distributorId: order.distributorId,
    customerUid: order.customerUid,
    lines: order.lines,
    ...order.contact,
  });
  return { kind: 'placed', orderId };
}
