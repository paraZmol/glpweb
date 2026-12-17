import { FieldError } from '@/components/common/text-field';
import type { Product } from '@/domain/catalog/product';
import type { Promotion } from '@/domain/pricing/promotion';
import type { Cart } from '@/features/orders/order-cart';
import { PhoneOrderNoPromotions, type PromotionsRetry } from './phone-order-notices';
import { PhoneOrderProducts } from './phone-order-products';

type PhoneOrderCartProps = {
  products: readonly Product[];
  promotions: readonly Promotion[];
  cart: Cart;
  error?: string | undefined;
  onChange: (cart: Cart) => void;
  /** The promotions could not be read: the notice of list price, with a retry (user 2026-12-13). */
  onRetryPromotions?: PromotionsRetry | undefined;
};

/** "Productos" of the phone form: what the caller asks for, and what is wrong with it. */
export function PhoneOrderCart({ error, onRetryPromotions, ...products }: PhoneOrderCartProps) {
  return (
    <div
      className="flex flex-col gap-2"
      data-invalid={error ? 'true' : undefined}
      tabIndex={error ? -1 : undefined}
    >
      <h3 className="font-heading text-lg font-bold">Productos</h3>
      {onRetryPromotions && <PhoneOrderNoPromotions {...onRetryPromotions} />}
      <PhoneOrderProducts {...products} />
      {error && <FieldError id="phone-cart-error">{error}</FieldError>}
    </div>
  );
}
