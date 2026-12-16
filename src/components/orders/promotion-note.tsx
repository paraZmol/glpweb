import { PromotionBadge } from '@/components/promotions/promotion-card';
import type { Product } from '@/domain/catalog/product';
import type { SaleMode } from '@/domain/catalog/sale-mode';
import { formatMoney } from '@/domain/money/format';
import { listPriceOf, unitPromoPriceCents } from '@/domain/pricing/discount';
import { type Promotion, promotionBadge, remainingUnits } from '@/domain/pricing/promotion';
import { describeValidity } from '@/domain/pricing/validity';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { maxPerOrderText } from '@/features/promotions/promotion-texts';
import type { LeftOutCause } from '@/domain/orders/promotion-pricer';
import { OfferLeftOut } from './line-offer';

type PromotionNoteProps = {
  product: Product;
  saleMode: SaleMode;
  promotion: Promotion;
  now: Date;
  /** Why the order would leave this offer out (it would charge the list price); null when not. */
  leftOut?: LeftOutCause | null;
};

/** What one unit costs and what it saves, as two phrases: "S/ 45.00 cada uno" and "Ahorras S/ 5.00". */
function savingParts(promotion: Promotion, product: Product, saleMode: SaleMode) {
  const { deal } = promotion;
  if (deal.type === 'buyXPayY') return { head: `Lleva ${deal.buyUnits}, paga ${deal.payUnits}` };
  const list = listPriceOf(product, saleMode) ?? 0;
  const unit = unitPromoPriceCents(deal, product, list) ?? list;
  const percent = deal.type === 'percentOff' ? ` (${deal.percent} %)` : '';
  const money = (cents: number) => formatMoney(cents, product.currency);
  return { head: `${money(unit)} cada uno`, tail: `Ahorras ${money(list - unit)}${percent}` };
}

/**
 * The promotion in force on a product of the order form (PLAN 4.2; marketing §3.1, H3 and H4):
 * the seal the system sets, its name, the price and the saving, the cap per order, what is left
 * of a total cap, until when, and its conditions whole. The price struck through stays the list
 * price of the card above. When the order would leave it out, the saving gives way to the reason.
 */
export function PromotionNote(props: PromotionNoteProps) {
  const { product, saleMode, promotion, now, leftOut = null } = props;
  const left = remainingUnits(promotion);
  const facts = [
    maxPerOrderText(promotion.maxUnitsPerOrder),
    left !== null && `Quedan ${left}`,
    describeValidity(promotion, now, DEFAULT_TIMEZONE),
  ].filter(Boolean);
  const { head, tail } = savingParts(promotion, product, saleMode);
  // A "Lleva 2, paga 1" offer is often named like that: the line would only repeat the title.
  const showHead = head !== promotion.title;
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-lg bg-aji/10 p-3.5 text-sm">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-bold">
        {/* An offer that does not apply must not promise a saving: the seal goes quiet. */}
        <PromotionBadge className={leftOut ? 'bg-muted text-muted-foreground' : undefined}>
          {promotionBadge(promotion.deal, product.currency)}
        </PromotionBadge>
        <span className="wrap-anywhere">{promotion.title}</span>
      </p>
      {leftOut ? (
        <OfferLeftOut
          cause={leftOut}
          listPriceCents={listPriceOf(product, saleMode) ?? 0}
          currency={product.currency}
        />
      ) : (
        (showHead || tail) && (
          <p className="tabular-nums">
            {showHead && <span className="block text-lg font-extrabold">{head}</span>}
            {tail && <span className="font-semibold">{tail}</span>}
          </p>
        )
      )}
      <ul className="flex flex-col gap-0.5 text-muted-foreground tabular-nums">
        {facts.map((fact) => (
          <li key={String(fact)}>{fact}</li>
        ))}
      </ul>
      {promotion.conditions.trim() && (
        <p className="w-full border-t border-aji/25 pt-2.5 wrap-anywhere">
          {promotion.conditions.trim()}
        </p>
      )}
    </div>
  );
}
