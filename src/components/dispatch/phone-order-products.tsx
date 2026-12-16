import { OfferLeftOut } from '@/components/orders/line-offer';
import { QuantityStepper } from '@/components/orders/quantity-stepper';
import { PromotionBadge } from '@/components/promotions/promotion-card';
import type { Product } from '@/domain/catalog/product';
import type { SaleMode } from '@/domain/catalog/sale-mode';
import { formatMoney } from '@/domain/money/format';
import { MAX_ORDER_LINES, MAX_PHONE_ORDER_CYLINDERS } from '@/domain/orders/constants';
import { cylinderCount, lineKey, listPriceOf } from '@/domain/orders/lines';
import { promotionOnOffer } from '@/domain/pricing/offer';
import { type Promotion, promotionBadge } from '@/domain/pricing/promotion';
import {
  type Cart,
  offerLeftOutCause,
  quantityOf,
  withQuantity,
} from '@/features/orders/order-cart';
import { useNow } from '@/lib/use-now';

const MODE_NAME: Record<SaleMode, string> = { refill: 'Recarga', full: 'Balón completo' };
const MODES: readonly SaleMode[] = ['refill', 'full'];

type PhoneOrderProductsProps = {
  products: readonly Product[];
  /** Each way of buying shows the promotion in force on it (PLAN 4.2). */
  promotions: readonly Promotion[];
  cart: Cart;
  onChange: (cart: Cart) => void;
};

/** What the caller asks for: each product and way of buying with its price and its − / +. */
export function PhoneOrderProducts({
  products,
  promotions,
  cart,
  onChange,
}: PhoneOrderProductsProps) {
  const isFull = cylinderCount(cart) >= MAX_PHONE_ORDER_CYLINDERS;
  const now = useNow();
  return (
    <ul className="flex flex-col divide-y rounded-lg bg-muted px-4">
      {products
        .filter((product) => product.active)
        .map((product) => (
          <li key={product.id} className="flex flex-col gap-2 py-3">
            <p className="font-semibold">
              {product.name} · {product.brand}
            </p>
            {MODES.map((mode) => {
              const price = listPriceOf(product, mode);
              if (price === null) return null;
              const line = { productId: product.id, saleMode: mode };
              const quantity = quantityOf(cart, product.id, mode);
              const isNewLine = quantity === 0 && !cart.some((l) => lineKey(l) === lineKey(line));
              const promotion = promotionOnOffer(product, mode, promotions, now);
              const leftOut =
                promotion === null
                  ? null
                  : offerLeftOutCause(
                      cart,
                      line,
                      products,
                      MAX_PHONE_ORDER_CYLINDERS,
                      promotions,
                      now,
                    );
              return (
                <div key={mode} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 text-[0.9375rem]">
                    {MODE_NAME[mode]}{' '}
                    <span className="font-semibold tabular-nums">
                      {formatMoney(price, product.currency)}
                    </span>
                    {promotion && (
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm">
                        <PromotionBadge>
                          {promotionBadge(promotion.deal, product.currency)}
                        </PromotionBadge>
                        <span className="wrap-anywhere">{promotion.title}</span>
                      </span>
                    )}
                    {leftOut && (
                      <OfferLeftOut
                        cause={leftOut}
                        listPriceCents={price}
                        currency={product.currency}
                      />
                    )}
                  </div>
                  <QuantityStepper
                    label={`${product.name} ${product.brand}, ${MODE_NAME[mode].toLowerCase()}`}
                    quantity={quantity}
                    canAdd={!isFull && !(isNewLine && cart.length >= MAX_ORDER_LINES)}
                    onChange={(next) =>
                      onChange(withQuantity(cart, line, next, MAX_PHONE_ORDER_CYLINDERS))
                    }
                  />
                </div>
              );
            })}
          </li>
        ))}
    </ul>
  );
}
