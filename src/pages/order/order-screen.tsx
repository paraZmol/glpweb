import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button, ButtonLink } from '@/components/common/button';
import type { Product } from '@/domain/catalog/product';
import type { Promotion } from '@/domain/pricing/promotion';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { useSession } from '@/features/auth/use-session';
import {
  type Cart,
  cartFromParam,
  cartToParam,
  cartTotalCents,
} from '@/features/orders/order-cart';
import type { Offer } from '@/features/orders/place-order';
import { useFocusKeeper } from '@/lib/use-focus-keeper';
import { CART_PARAM, signInPathFrom } from '@/lib/routes';
import { type OrderBase, OrderLayout } from './order-layout';
import { SignedInOrder } from './signed-in-order';

/** Nobody is signed in: the way in, and the products stay exactly as chosen when they return. */
function SignInAction() {
  const { pathname, search } = useLocation();
  return (
    <>
      <p className="text-[0.9375rem] font-semibold">
        Para hacer tu pedido entra con tu cuenta de Google. Tus productos se quedan como están.
      </p>
      <ButtonLink to={signInPathFrom(`${pathname}${search}`)} size="lg">
        Ingresar para pedir
      </ButtonLink>
    </>
  );
}

type OrderScreenProps = {
  distributor: PublicDistributor;
  /** What is on sale, as the page read it. */
  products: readonly Product[];
  /** The published promotions not ended, as the page read them (PLAN 4.2). */
  promotions: readonly Promotion[];
};

/**
 * `/d/{slug}/pedir` with its data in hand. What was chosen lives in the address (`?c=`), so a
 * reload, the way out to sign in and the way back keep it; nothing personal is kept anywhere.
 */
export function OrderScreen({
  distributor,
  products: onSale,
  promotions: inForce,
}: OrderScreenProps) {
  const [params, setParams] = useSearchParams();
  const [fresh, setFresh] = useState<Offer | null>(null);
  // Folded or not, the conditions outlive the states of the form under them (loading, ready).
  const [conditionsOpen, setConditionsOpen] = useState(false);
  const focusKeeper = useFocusKeeper();
  const session = useSession();
  const products = fresh?.products ?? onSale;
  const promotions = fresh?.promotions ?? inForce;
  const text = params.get(CART_PARAM);
  const cart = useMemo(() => cartFromParam(text, products), [text, products]);

  const setCart = (next: Cart) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        const param = cartToParam(next);
        if (param) updated.set(CART_PARAM, param);
        else updated.delete(CART_PARAM);
        return updated;
      },
      { replace: true },
    );
  const base: OrderBase = {
    distributor,
    products,
    promotions,
    cart,
    onCartChange: setCart,
    conditionsOpen,
    onConditionsToggle: setConditionsOpen,
    focusKeeper,
  };

  if (session.status === 'signedIn') {
    return <SignedInOrder base={base} uid={session.session.uid} onOfferChanged={setFresh} />;
  }
  const isKnown = session.status === 'signedOut';
  return (
    <OrderLayout
      {...base}
      totalCents={cartTotalCents(cart, products, distributor.maxCylindersPerOrder, promotions)}
      minutes={null}
      delivery={null}
      action={
        isKnown ? (
          <SignInAction />
        ) : (
          <Button size="lg" disabled>
            Hacer pedido
          </Button>
        )
      }
    />
  );
}
