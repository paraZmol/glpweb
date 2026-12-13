import { PromotionBadge } from '@/components/promotions/promotion-card';
import type { Product } from '@/domain/catalog/product';
import type { SaleMode } from '@/domain/catalog/sale-mode';
import { formatMoney } from '@/domain/money/format';
import { listPriceOf, unitPromoPriceCents } from '@/domain/pricing/discount';
import { type Promotion, promotionBadge, remainingUnits } from '@/domain/pricing/promotion';
import { describeValidity } from '@/domain/pricing/validity';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { maxPerOrderText } from '@/features/promotions/promotion-texts';

type PromotionNoteProps = {
  product: Product;
  saleMode: SaleMode;
  promotion: Promotion;
  now: Date;
};

/** "Ahorras S/ 4.00 (10 %)" or "Lleva 2, paga 1": what one unit, or one group, saves. */
function savingText(promotion: Promotion, product: Product, saleMode: SaleMode): string {
  const { deal } = promotion;
  if (deal.type === 'buyXPayY') return `Lleva ${deal.buyUnits}, paga ${deal.payUnits}`;
  const list = listPriceOf(product, saleMode) ?? 0;
  const unit = unitPromoPriceCents(deal, product, list) ?? list;
  const percent = deal.type === 'percentOff' ? ` (${deal.percent} %)` : '';
  return `${formatMoney(unit, product.currency)} cada uno. Ahorras ${formatMoney(list - unit, product.currency)}${percent}`;
}

/**
 * The promotion in force on a product of the order form (PLAN 4.2; marketing §3.1, H3 and H4):
 * the seal the system sets, its name, the price and the saving, the cap per order, what is left
 * of a total cap, until when, and its conditions whole. The price struck through stays the list
 * price of the card above.
 */
export function PromotionNote({ product, saleMode, promotion, now }: PromotionNoteProps) {
  const left = remainingUnits(promotion);
  const facts = [
    maxPerOrderText(promotion.maxUnitsPerOrder),
    left !== null && `Quedan ${left}`,
    describeValidity(promotion, now, DEFAULT_TIMEZONE),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg bg-aji/10 p-2.5 text-sm">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <PromotionBadge>{promotionBadge(promotion.deal, product.currency)}</PromotionBadge>
        <span className="wrap-anywhere">{promotion.title}</span>
      </p>
      <p className="font-semibold tabular-nums">{savingText(promotion, product, saleMode)}</p>
      <p className="text-muted-foreground tabular-nums">{facts}</p>
      {promotion.conditions.trim() && (
        <p className="wrap-anywhere">{promotion.conditions.trim()}</p>
      )}
    </div>
  );
}
