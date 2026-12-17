import type { OrderLine } from '../orders/lines';
import { cylindersByProduct } from '../orders/lines';
import type { Load } from './shift';

type DeliveredLine = Pick<OrderLine, 'productId' | 'quantity'>;

/**
 * The delivery counter of a shift after delivering an order with `lines` (PLAN 5.4, user
 * 2026-12-15): each product of the order adds its units, refill and full alike. The request that
 * marks the order delivered writes it, and the rules check it adds exactly this.
 */
export function soldLoadAfter(sold: Load, lines: readonly DeliveredLine[]): Record<string, number> {
  const after: Record<string, number> = { ...sold };
  for (const [productId, units] of cylindersByProduct(lines)) {
    after[productId] = (after[productId] ?? 0) + units;
  }
  return after;
}

/**
 * Products of the order the shift cannot deliver: not in its approved load, or more units than
 * the approved load leaves after what it already delivered. The rules refuse such a delivery
 * (`soldLoad[p] <= approvedLoad[p]`).
 */
export function deliveryOverload(
  approved: Load,
  sold: Load,
  lines: readonly DeliveredLine[],
): string[] {
  const after = soldLoadAfter(sold, lines);
  return [...cylindersByProduct(lines).keys()].filter(
    (productId) => (after[productId] ?? 0) > (approved[productId] ?? 0),
  );
}

/**
 * What the shift delivered, by product: its counter, or for a shift opened before the counter
 * existed (`soldLoad` null) the lines of the orders it delivered.
 */
export function deliveredByProduct(
  soldLoad: Load | null,
  deliveredLines: readonly DeliveredLine[],
): Load {
  return soldLoad ?? Object.fromEntries(cylindersByProduct(deliveredLines));
}
