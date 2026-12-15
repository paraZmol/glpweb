import type { SaleMode } from '../catalog/sale-mode';
import { appliesTo, discountOf, listPriceOf, type PricedProduct } from './discount';
import type { Promotion } from './promotion';

/** The units a promotion prices together: a group of "lleva X, paga Y", or a single unit. */
const groupOf = (promotion: Promotion) =>
  promotion.deal.type === 'buyXPayY' ? promotion.deal.buyUnits : 1;

/**
 * The promotion a customer sees on a product sold one way at `now` (marketing §3.1: "si hay dos,
 * el cliente ve solo la que le deja el menor precio"): among those that apply, the one that saves
 * the most per unit of its group; a tie goes to the lowest slot, as in `priceOrder`. Null when
 * none applies.
 */
export function promotionOnOffer(
  product: PricedProduct,
  saleMode: SaleMode,
  promotions: readonly Promotion[],
  now: Date,
): Promotion | null {
  const listPriceCents = listPriceOf(product, saleMode);
  if (listPriceCents === null) return null;
  let best: { promotion: Promotion; perUnit: number } | null = null;
  for (const promotion of promotions) {
    if (!appliesTo(promotion, product, saleMode, now)) continue;
    const units = groupOf(promotion);
    const perUnit =
      discountOf(promotion.deal, product, listPriceCents, units).discountCents / units;
    const isBetter =
      best === null ||
      perUnit > best.perUnit ||
      (perUnit === best.perUnit && promotion.id < best.promotion.id);
    if (isBetter) best = { promotion, perUnit };
  }
  return best?.promotion ?? null;
}
