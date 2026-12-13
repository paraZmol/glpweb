import { priceOrder, type PricedLine as PromotionLine } from '../pricing/price-order';
import type { Promotion } from '../pricing/promotion';
import { MAX_ORDER_LINES, MAX_PROMOTIONS_PER_ORDER } from './constants';
import type { OrderPricer, PricedLine } from './pricer';

// The promotions of PLAN 3.5 applied to an order (PLAN 4.2, user 2026-12-13): `priceOrder` of
// src/domain/pricing decides the price of each line, and this file keeps the result within what
// one order can carry and the rules can check in one request.

/** Units of each promotion in the lines: what its `soldUnits` grows by when the order is made. */
export function unitsByPromotion(
  lines: readonly Pick<PricedLine, 'promotionId' | 'quantity'>[],
): Map<string, number> {
  const units = new Map<string, number>();
  for (const line of lines) {
    if (line.promotionId === null) continue;
    units.set(line.promotionId, (units.get(line.promotionId) ?? 0) + line.quantity);
  }
  return units;
}

function discountByPromotion(lines: readonly PricedLine[]): Map<string, number> {
  const discounts = new Map<string, number>();
  for (const line of lines) {
    if (line.promotionId === null) continue;
    discounts.set(line.promotionId, (discounts.get(line.promotionId) ?? 0) + line.discountCents);
  }
  return discounts;
}

const fits = (lines: readonly PricedLine[]) =>
  lines.length <= MAX_ORDER_LINES && unitsByPromotion(lines).size <= MAX_PROMOTIONS_PER_ORDER;

/** The promotion of the lines that saves the least; a tie drops the highest slot. */
function weakest(lines: readonly PricedLine[]): string | null {
  const ranked = [...discountByPromotion(lines)].sort(
    ([idA, centsA], [idB, centsB]) => centsA - centsB || idB.localeCompare(idA),
  );
  return ranked[0]?.[0] ?? null;
}

const withoutTotal = ({ totalCents: _total, ...line }: PromotionLine): PricedLine => line;

/**
 * The pricer of an order with the promotions of its distributor (glp-domain §5b): one promotion
 * per line, the cheapest for the customer, frozen as `priceOrder` gives it. A promotion splits a
 * line (units over its cap, the free units of "lleva X, paga Y"), so when the order would pass
 * `MAX_ORDER_LINES` lines or `MAX_PROMOTIONS_PER_ORDER` promotions, the promotion that saves the
 * least is left out and the order is priced again, until it fits. Without promotions the lines are
 * the ones asked for. Same errors as `priceOrder`.
 */
export function promotionPricer(promotions: readonly Promotion[]): OrderPricer {
  return ({ lines, products, at }) => {
    let offered = [...promotions];
    for (;;) {
      const priced = priceOrder(lines, products, offered, at).lines.map(withoutTotal);
      const dropped = fits(priced) ? null : weakest(priced);
      if (dropped === null) return priced;
      offered = offered.filter((promotion) => promotion.id !== dropped);
    }
  };
}
