import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandTheme } from '@/components/brand/brand-theme';
import { TextLink } from '@/components/common/text-link';
import { OrderProducts } from '@/components/orders/order-products';
import { OrderSummary } from '@/components/orders/order-summary';
import type { Product } from '@/domain/catalog/product';
import { cylinderCount } from '@/domain/orders/lines';
import type { PublicDistributor } from '@/domain/tenancy/types';
import type { Promotion } from '@/domain/pricing/promotion';
import { type Cart, priceCart } from '@/features/orders/order-cart';
import { limitReached, soldBy } from '@/features/orders/order-copy';
import { ICON_STROKE } from '@/lib/icons';
import { type FocusKeeper, useKeepFocus } from '@/lib/use-focus-keeper';
import { distributorPath } from '@/lib/routes';
import { TotalBar } from './total-bar';

export type OrderLayoutProps = {
  distributor: PublicDistributor;
  products: readonly Product[];
  /** The live promotions the page read (PLAN 4.2). */
  promotions: readonly Promotion[];
  cart: Cart;
  onCartChange: (cart: Cart) => void;
  /** The conditions unfolded or not: held by the screen, above every state of the form. */
  conditionsOpen: boolean;
  onConditionsToggle: (open: boolean) => void;
  /** Where the keyboard stood: the form under the layout is replaced as its data arrives. */
  focusKeeper: FocusKeeper;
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
  | 'distributor'
  | 'products'
  | 'promotions'
  | 'cart'
  | 'onCartChange'
  | 'conditionsOpen'
  | 'onConditionsToggle'
  | 'focusKeeper'
>;

/**
 * The order form in two columns on a desktop, products and delivery on the left and the summary
 * following the reader on the right; one column on a phone (design-craft §4: what, where, confirm).
 */
export function OrderLayout({
  distributor,
  products,
  promotions,
  cart,
  onCartChange,
  conditionsOpen,
  onConditionsToggle,
  focusKeeper,
  totalCents,
  minutes,
  delivery,
  action,
}: OrderLayoutProps) {
  const max = distributor.maxCylindersPerOrder;
  const priced = priceCart(cart, products, max, promotions);
  const keep = useKeepFocus<HTMLDivElement>(focusKeeper);
  return (
    <BrandTheme color={distributor.brandColor} className="flex flex-1 flex-col pb-24 lg:pb-0">
      <div
        ref={keep.root}
        onFocus={keep.onFocus}
        onBlur={keep.onBlur}
        className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-10"
      >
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
                promotions={promotions}
                cart={cart}
                maxCylinders={max}
                onCartChange={onCartChange}
              />
              <div aria-live="polite" className="-mt-4">
                {cylinderCount(cart) >= max && (
                  <p className="pt-4 font-semibold">{limitReached(max)}</p>
                )}
              </div>
            </section>
            {delivery}
          </div>
          <OrderSummary
            distributor={distributor}
            products={products}
            promotions={promotions}
            cart={cart}
            lines={priced?.lines ?? null}
            totalCents={totalCents}
            leftOut={priced?.leftOut}
            minutes={minutes}
            conditionsOpen={conditionsOpen}
            onConditionsToggle={onConditionsToggle}
          >
            {action}
          </OrderSummary>
        </div>
      </div>
      {totalCents !== null && <TotalBar totalCents={totalCents} currency={distributor.currency} />}
    </BrandTheme>
  );
}
