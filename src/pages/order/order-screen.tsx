import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button, ButtonLink } from '@/components/common/button';
import type { Product } from '@/domain/catalog/product';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { useSession } from '@/features/auth/use-session';
import {
  type Cart,
  cartFromParam,
  cartToParam,
  cartTotalCents,
} from '@/features/orders/order-cart';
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
};

/**
 * `/d/{slug}/pedir` with its data in hand. What was chosen lives in the address (`?c=`), so a
 * reload, the way out to sign in and the way back keep it; nothing personal is kept anywhere.
 */
export function OrderScreen({ distributor, products: onSale }: OrderScreenProps) {
  const [params, setParams] = useSearchParams();
  const [fresh, setFresh] = useState<readonly Product[] | null>(null);
  const session = useSession();
  const products = fresh ?? onSale;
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
  const base: OrderBase = { distributor, products, cart, onCartChange: setCart };

  if (session.status === 'signedIn') {
    return <SignedInOrder base={base} uid={session.session.uid} onCatalogChanged={setFresh} />;
  }
  const isKnown = session.status === 'signedOut';
  return (
    <OrderLayout
      {...base}
      totalCents={cartTotalCents(cart, products, distributor.maxCylindersPerOrder)}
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
