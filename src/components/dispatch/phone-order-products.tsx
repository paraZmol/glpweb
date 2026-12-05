import { QuantityStepper } from '@/components/orders/quantity-stepper';
import type { Product } from '@/domain/catalog/product';
import type { SaleMode } from '@/domain/catalog/sale-mode';
import { formatMoney } from '@/domain/money/format';
import { MAX_ORDER_LINES, MAX_PHONE_ORDER_CYLINDERS } from '@/domain/orders/constants';
import { cylinderCount, lineKey, listPriceOf } from '@/domain/orders/lines';
import { type Cart, quantityOf, withQuantity } from '@/features/orders/order-cart';

const MODE_NAME: Record<SaleMode, string> = { refill: 'Recarga', full: 'Balón completo' };
const MODES: readonly SaleMode[] = ['refill', 'full'];

type PhoneOrderProductsProps = {
  products: readonly Product[];
  cart: Cart;
  onChange: (cart: Cart) => void;
};

/** What the caller asks for: each product and way of buying with its price and its − / +. */
export function PhoneOrderProducts({ products, cart, onChange }: PhoneOrderProductsProps) {
  const isFull = cylinderCount(cart) >= MAX_PHONE_ORDER_CYLINDERS;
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
              return (
                <div key={mode} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.9375rem]">
                    {MODE_NAME[mode]}{' '}
                    <span className="font-semibold tabular-nums">
                      {formatMoney(price, product.currency)}
                    </span>
                  </p>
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
