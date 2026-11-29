import { listPublicCatalog } from '../../data/products-repo';
import type { Product } from '../../domain/catalog/product';
import type { OrderLine } from '../../domain/orders/lines';
import { type RepeatedOrder, repeatOrder } from '../../domain/orders/repeat';
import { cartToParam } from './order-cart';

export interface RepeatPlan {
  /** The cart for the order form, as the address carries it; empty when nothing is left. */
  cart: string;
  dropped: RepeatedOrder['dropped'];
}

/**
 * "Pedir lo mismo" (PLAN 4.6): what a finished order asked for, checked against what the
 * distributor sells now (one read per product on sale). Prices are not copied: the form shows
 * and charges today's. It only prepares a cart; sending an order is always the person's act.
 */
export async function planRepeat(
  distributorId: string,
  lines: readonly OrderLine[],
  readCatalog: (distributorId: string) => Promise<Product[]> = listPublicCatalog,
): Promise<RepeatPlan> {
  const { lines: requests, dropped } = repeatOrder(lines, await readCatalog(distributorId));
  return { cart: cartToParam(requests), dropped };
}
