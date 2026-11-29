import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandTheme } from '@/components/brand/brand-theme';
import { buttonClassName } from '@/components/common/button';
import { TextLink } from '@/components/common/text-link';
import { OrderProducts } from '@/components/orders/order-products';
import { OrderSummary } from '@/components/orders/order-summary';
import type { Product } from '@/domain/catalog/product';
import { formatMoney } from '@/domain/money/format';
import { cylinderCount } from '@/domain/orders/lines';
import type { PublicDistributor } from '@/domain/tenancy/types';
import type { Cart } from '@/features/orders/order-cart';
import { REFUSALS, soldBy } from '@/features/orders/order-copy';
import { ICON_STROKE } from '@/lib/icons';
import { distributorPath } from '@/lib/routes';

export type OrderLayoutProps = {
  distributor: PublicDistributor;
  products: readonly Product[];
  cart: Cart;
  onCartChange: (cart: Cart) => void;
  totalCents: number | null;
  minutes: number | null;
  /** Step two: the addresses and the contact, or nothing while nobody is signed in. */
  delivery: ReactNode;
  /** What goes under the summary: the button, or the way in. */
  action: ReactNode;
};

/** What every state of the form shares: the distributor, what is on sale and what was chosen. */
export type OrderBase = Pick<
  OrderLayoutProps,
  'distributor' | 'products' | 'cart' | 'onCartChange'
>;

/** A phone keeps the total in reach and one tap from the summary, where the button lives. */
function TotalBar({ totalCents, currency }: { totalCents: number; currency: string }) {
  return (
    <div
      data-bottom-nav=""
      className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 bg-card px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-raised lg:hidden"
    >
      <p className="flex-1 font-heading text-xl font-extrabold tabular-nums">
        <span className="block text-sm font-semibold text-muted-foreground">Total</span>
        {formatMoney(totalCents, currency)}
      </p>
      <a href="#resumen" className={buttonClassName({ variant: 'primary' })}>
        Revisar y pedir
      </a>
    </div>
  );
}

/**
 * The order form in two columns on a desktop, products and delivery on the left and the summary
 * following the reader on the right; one column on a phone (design-craft §4: what, where, confirm).
 */
export function OrderLayout({
  distributor,
  products,
  cart,
  onCartChange,
  totalCents,
  minutes,
  delivery,
  action,
}: OrderLayoutProps) {
  const max = distributor.maxCylindersPerOrder;
  return (
    <BrandTheme color={distributor.brandColor} className="flex flex-1 flex-col pb-24 lg:pb-0">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-10">
        <TextLink
          to={distributorPath(distributor.slug)}
          className="inline-flex items-center gap-1.5"
        >
          <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={ICON_STROKE} />
          {distributor.name}
        </TextLink>
        <h1 className="mt-3 text-[2.125rem] font-extrabold text-balance lg:text-5xl">
          Haz tu pedido.
        </h1>
        <p className="mt-2 max-w-prose text-lg text-muted-foreground">{soldBy(distributor.name)}</p>
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-12">
          <div className="flex min-w-0 flex-col gap-10">
            <section aria-labelledby="productos" className="flex flex-col gap-4">
              <h2 id="productos" className="text-[1.75rem] font-extrabold lg:text-3xl">
                ¿Qué necesitas?
              </h2>
              <OrderProducts
                products={products}
                cart={cart}
                maxCylinders={max}
                onCartChange={onCartChange}
              />
              {cylinderCount(cart) >= max && (
                <p className="font-semibold">{REFUSALS.tooManyCylinders(distributor.name, max)}</p>
              )}
            </section>
            {delivery}
          </div>
          <OrderSummary
            distributor={distributor}
            products={products}
            cart={cart}
            totalCents={totalCents}
            minutes={minutes}
          >
            {action}
          </OrderSummary>
        </div>
      </div>
      {totalCents !== null && <TotalBar totalCents={totalCents} currency={distributor.currency} />}
    </BrandTheme>
  );
}
