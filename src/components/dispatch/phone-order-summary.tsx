import {
  LineOffer,
  LinePrice,
  OrderSaving,
  PromotionCapNote,
} from '@/components/orders/line-offer';
import { formatMoney } from '@/domain/money/format';
import type { Promotion } from '@/domain/pricing/promotion';
import type { CartPricing } from '@/features/orders/order-cart';
import { PhoneOrderTotalNotice } from './phone-order-notices';

type PhoneOrderSummaryProps = {
  pricing: CartPricing;
  promotions: readonly Promotion[];
  currency: string;
  minutes: number | null;
  distributorName: string;
};

/**
 * What the person on the phone pays, as the order will freeze it (PLAN 4.2): only the lines that
 * take a promotion are listed, with its name and the saving, so the office can say it aloud;
 * then the total to read back and the notice of 4.4.
 */
export function PhoneOrderSummary(props: PhoneOrderSummaryProps) {
  const { pricing, promotions, currency, minutes, distributorName } = props;
  const total = formatMoney(pricing.totals.totalCents, currency);
  const promoted = pricing.lines.filter((line) => line.discountCents > 0);
  const titleOf = (id: string | null) => promotions.find((p) => p.id === id)?.title;
  return (
    <div className="flex flex-col gap-1">
      {promoted.length > 0 && (
        <ul aria-label="Ofertas del pedido" className="mb-2 flex flex-col divide-y border-y">
          {promoted.map((line, index) => (
            <li key={`${line.productId}-${line.saleMode}-${index}`} className="flex gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold wrap-anywhere">
                  {line.quantity} × {line.name} · {line.brand}
                </p>
                <LineOffer line={line} currency={currency} title={titleOf(line.promotionId)} />
              </div>
              <LinePrice line={line} currency={currency} />
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-baseline justify-between font-heading text-2xl font-extrabold">
        <span>Total</span>
        <span className="tabular-nums">{total}</span>
      </p>
      <OrderSaving discountCents={pricing.totals.discountCents} currency={currency} />
      <PromotionCapNote show={pricing.isOverPromotionCap} />
      <PhoneOrderTotalNotice total={total} minutes={minutes} name={distributorName} />
    </div>
  );
}
