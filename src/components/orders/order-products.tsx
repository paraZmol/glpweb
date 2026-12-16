import { useState } from 'react';
import { ProductCard } from '@/components/catalog/product-card';
import { Stagger } from '@/components/motion/stagger';
import { type Product, toProductOffer } from '@/domain/catalog/product';
import type { SaleMode } from '@/domain/catalog/sale-mode';
import { MAX_ORDER_LINES } from '@/domain/orders/constants';
import { cylinderCount, lineKey } from '@/domain/orders/lines';
import { promotionOnOffer } from '@/domain/pricing/offer';
import type { Promotion } from '@/domain/pricing/promotion';
import {
  type Cart,
  offerLeftOutCause,
  quantityOf,
  withQuantity,
} from '@/features/orders/order-cart';
import { PromotionNote } from './promotion-note';
import { QuantityStepper } from './quantity-stepper';
import { useNow } from '@/lib/use-now';

type OrderProductsProps = {
  products: readonly Product[];
  /** The live promotions: each card shows the one in force on the way it shows (PLAN 4.2). */
  promotions: readonly Promotion[];
  cart: Cart;
  maxCylinders: number;
  onCartChange: (cart: Cart) => void;
};

/**
 * The cards of the public page, each with its stepper (PLAN 4.2). A product sold both ways is
 * two lines of the order: the card shows one way at a time and the stepper counts that one.
 */
export function OrderProducts(props: OrderProductsProps) {
  const { products, promotions, cart, maxCylinders, onCartChange } = props;
  const [modes, setModes] = useState<Record<string, SaleMode>>({});
  const now = useNow();
  const isFull = cylinderCount(cart) >= maxCylinders;

  return (
    <Stagger className="grid gap-3 lg:grid-cols-2 lg:gap-4">
      {products.map((product) => {
        const offer = toProductOffer(product);
        const mode = product.fullPriceCents === null ? 'refill' : (modes[product.id] ?? 'refill');
        const line = { productId: product.id, saleMode: mode };
        const quantity = quantityOf(cart, product.id, mode);
        const isNewLine = quantity === 0 && !cart.some((l) => lineKey(l) === lineKey(line));
        const linesAreFull = isNewLine && cart.length >= MAX_ORDER_LINES;
        const promotion = promotionOnOffer(product, mode, promotions, now);
        return (
          <ProductCard
            key={product.id}
            product={offer}
            mode={mode}
            onModeChange={(next) => setModes((current) => ({ ...current, [product.id]: next }))}
            note={
              promotion && (
                <PromotionNote
                  product={product}
                  saleMode={mode}
                  promotion={promotion}
                  now={now}
                  leftOut={offerLeftOutCause(cart, line, products, maxCylinders, promotions, now)}
                />
              )
            }
            action={
              <QuantityStepper
                label={`${offer.name ?? 'Balón'} ${offer.brandName}, ${mode === 'full' ? 'balón completo' : 'recarga'}`}
                quantity={quantity}
                canAdd={!isFull && !linesAreFull}
                onChange={(next) => onCartChange(withQuantity(cart, line, next, maxCylinders))}
              />
            }
          />
        );
      })}
    </Stagger>
  );
}
