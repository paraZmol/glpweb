import { priceOrder, type PricedLine as PromotionLine } from '../pricing/price-order';
import type { Promotion } from '../pricing/promotion';
import { MAX_ORDER_LINES, MAX_PROMOTIONS_PER_ORDER } from './constants';
import { lineKey } from './lines';
import type { OrderPricer, PricedLine, PricingInput } from './pricer';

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

/** The line as the order freezes it: without its total, with the title of its promotion. */
function frozen(
  { totalCents: _total, ...line }: PromotionLine,
  promotions: readonly Promotion[],
): PricedLine {
  const promotion = promotions.find((candidate) => candidate.id === line.promotionId);
  return { ...line, promotionTitle: promotion?.title ?? null };
}

/**
 * The pricer of an order with the promotions of its distributor (glp-domain §5b): one promotion
 * per line, the cheapest for the customer, frozen as `priceOrder` gives it. A promotion splits a
 * line (units over its cap, the free units of "lleva X, paga Y"), so when the order would pass
 * `MAX_ORDER_LINES` lines or `MAX_PROMOTIONS_PER_ORDER` promotions, the promotion that saves the
 * least is left out and the order is priced again, until it fits. Each line that takes a promotion
 * carries its title, frozen with the price (user 2026-12-13). Without promotions the lines are
 * the ones asked for. Same errors as `priceOrder`.
 */
export function promotionPricer(promotions: readonly Promotion[]): OrderPricer {
  return ({ lines, products, at }) => {
    let offered = [...promotions];
    for (;;) {
      const priced = priceOrder(lines, products, offered, at).lines.map((line) =>
        frozen(line, offered),
      );
      const dropped = fits(priced) ? null : weakest(priced);
      if (dropped === null) return priced;
      offered = offered.filter((promotion) => promotion.id !== dropped);
    }
  };
}

/** A promotion and the units an order gives back to its `soldUnits`. */
export interface UnitsBack {
  promotion: Promotion;
  units: number;
}

/**
 * What cancelling an order gives back (PLAN 4.2, user 2026-12-13): to each promotion its lines
 * name, the units they took, so ordering and cancelling do not use up an offer. Only to the
 * promotion the order took: one created after the order holds a reused slot and gets nothing.
 * `promotions` are the ones the person can read now; the rules demand the others back only where
 * nobody could take them (switched off, ended, of a distributor that does not take orders).
 */
export function unitsToGiveBack(
  order: { lines: readonly Pick<PricedLine, 'promotionId' | 'quantity'>[]; createdAt: Date },
  promotions: readonly Promotion[],
): UnitsBack[] {
  const units = unitsByPromotion(order.lines);
  return promotions
    .filter((promotion) => units.has(promotion.id))
    .filter((promotion) => promotion.createdAt.getTime() < order.createdAt.getTime())
    .map((promotion) => ({ promotion, units: units.get(promotion.id) ?? 0 }));
}

/**
 * Whether more different promotions would apply to these lines than one order takes
 * (`MAX_PROMOTIONS_PER_ORDER`, accepted by the user on 2026-12-13): then the ones that save the
 * least are left out, and the summary says so (a product may show an offer the order does not
 * get). Same input as the pricer.
 */
export function leavesOutPromotions(
  input: PricingInput,
  promotions: readonly Promotion[],
): boolean {
  const all = priceOrder(input.lines, input.products, promotions, input.at).lines;
  return unitsByPromotion(all).size > MAX_PROMOTIONS_PER_ORDER;
}

/** Why an offer stays out of an order: too many different offers, or too many lines once split. */
export type LeftOutCause = 'offerCap' | 'lineCap';

/**
 * The lines (`lineKey`) whose offer the order leaves out, each with the cause: the cap of
 * promotions (`MAX_PROMOTIONS_PER_ORDER`) or the split lines passing `MAX_ORDER_LINES`. The
 * product shows an offer and the order charges its list price. It is whatever the pricer drops, so
 * a card and the summary never disagree. Empty while nothing is left out. Each screen says it on
 * the product itself, not only next to the total (legal and UX review, 2026-12-14).
 */
export function linesLeftOut(
  input: PricingInput,
  promotions: readonly Promotion[],
): ReadonlyMap<string, LeftOutCause> {
  const taken = unitsByPromotion(promotionPricer(promotions)(input));
  const all = priceOrder(input.lines, input.products, promotions, input.at).lines;
  const cause: LeftOutCause =
    unitsByPromotion(all).size > MAX_PROMOTIONS_PER_ORDER ? 'offerCap' : 'lineCap';
  return new Map(
    all
      .filter((line) => line.promotionId !== null && !taken.has(line.promotionId))
      .map((line) => [lineKey(line), cause]),
  );
}
