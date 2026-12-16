import type { ReactNode } from 'react';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import { listPriceOf, type OrderLine } from '@/domain/orders/lines';
import { orderTotals } from '@/domain/orders/totals';
import type { LeftOutCause } from '@/domain/orders/promotion-pricer';
import type { Promotion } from '@/domain/pricing/promotion';
import type { PublicDistributor } from '@/domain/tenancy/types';
import type { Cart } from '@/features/orders/order-cart';
import { totalNotice } from '@/features/orders/order-copy';
import { ComplaintsNotice } from './complaints-notice';
import { OrderSaving, PromotionCapNote } from './line-offer';
import { OrderNotices } from './order-notices';
import { SummaryLines } from './summary-lines';

type OrderSummaryProps = {
  distributor: PublicDistributor;
  products: readonly Product[];
  promotions: readonly Promotion[];
  cart: Cart;
  /** The cart priced as the order would freeze it; null while it cannot be ordered. */
  lines: readonly OrderLine[] | null;
  /** Null while the cart is empty or holds something that cannot be sold, or not shown yet. */
  totalCents: number | null;
  /** The lines at list price because the order takes no more offers (`CartPricing.leftOut`). */
  leftOut?: ReadonlyMap<string, LeftOutCause>;
  minutes: number | null;
  conditionsOpen: boolean;
  onConditionsToggle: (open: boolean) => void;
  /** The alert, the button and the text under it. */
  children: ReactNode;
};

const NOTHING_LEFT_OUT: ReadonlyMap<string, LeftOutCause> = new Map();

/**
 * The chosen lines at list price, as frozen lines, while the cart cannot be priced (something
 * left the sale): what was chosen stays in sight.
 */
function pricedLines(cart: Cart, products: readonly Product[], lines: readonly OrderLine[] | null) {
  if (lines) return lines;
  return cart.flatMap((line): OrderLine[] => {
    const product = products.find((p) => p.id === line.productId);
    const unit = product ? listPriceOf(product, line.saleMode) : null;
    if (!product || unit === null) return [];
    const { name, brand, weightKg } = product;
    const price = { listPriceCents: unit, unitPriceCents: unit, discountCents: 0 };
    return [{ ...line, name, brand, weightKg, ...price, promotionId: null, promotionTitle: null }];
  });
}

/** "Tu pedido": the lines, the total in plain sight with the texts the law asks next to it. */
export function OrderSummary({
  distributor,
  products,
  promotions,
  cart,
  lines,
  totalCents,
  leftOut = NOTHING_LEFT_OUT,
  minutes,
  conditionsOpen,
  onConditionsToggle,
  children,
}: OrderSummaryProps) {
  const { currency } = distributor;
  const discountCents = lines ? orderTotals(lines).discountCents : 0;
  return (
    <section
      id="resumen"
      aria-labelledby="resumen-titulo"
      className="scroll-mt-24 rounded-xl bg-card p-5 shadow-raised lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)] lg:p-6"
    >
      <h2 id="resumen-titulo" className="text-2xl font-extrabold">
        Tu pedido
      </h2>
      {cart.length === 0 ? (
        <p className="mt-4 rounded-lg bg-muted p-4 text-muted-foreground">
          Todavía no agregaste nada. Elige tus balones y aquí ves cuánto pagas.
        </p>
      ) : (
        <SummaryLines
          lines={pricedLines(cart, products, lines)}
          promotions={promotions}
          currency={currency}
          leftOut={leftOut}
        />
      )}
      {totalCents !== null && (
        <div className="mt-3 border-t pt-3">
          <p className="flex items-baseline justify-between font-heading text-2xl font-extrabold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(totalCents, currency)}</span>
          </p>
          <OrderSaving discountCents={discountCents} currency={currency} className="mt-1" />
          <PromotionCapNote leftOut={leftOut} className="mt-1" />
          <p className="mt-1 text-[0.9375rem] text-muted-foreground">
            {totalNotice(formatMoney(totalCents, currency))}
          </p>
        </div>
      )}
      <div className="mt-4">
        <OrderNotices
          distributor={distributor}
          hasRefill={cart.some((line) => line.saleMode === 'refill')}
          hasFull={cart.some((line) => line.saleMode === 'full')}
          minutes={minutes}
          conditionsOpen={conditionsOpen}
          onConditionsToggle={onConditionsToggle}
        />
      </div>
      <div className="mt-5 flex flex-col gap-3">{children}</div>
      <div className="mt-5 border-t pt-4 text-[0.9375rem] text-muted-foreground">
        <ComplaintsNotice distributor={distributor} />
      </div>
    </section>
  );
}
