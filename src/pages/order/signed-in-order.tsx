import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Button } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAddresses } from '@/features/addresses/use-addresses';
import { useUserProfile } from '@/features/auth/use-user-profile';
import { destinationState, ROUTES } from '@/lib/routes';
import { useLastReady } from '@/lib/use-last-ready';
import type { Offer } from '@/features/orders/place-order';
import { useOnlineStatus } from '@/lib/use-online-status';
import { type OrderBase, OrderLayout } from './order-layout';
import { ReadyOrder } from './ready-order';

type SignedInOrderProps = {
  base: OrderBase;
  uid: string;
  onOfferChanged: (offer: Offer) => void;
};

/** The form while its data is not here: the same frame, the products already choosable. */
function WaitingOrder({ base, delivery }: { base: OrderBase; delivery: ReactNode }) {
  return (
    <OrderLayout
      {...base}
      totalCents={null}
      minutes={null}
      delivery={delivery}
      action={
        <Button size="lg" disabled>
          Hacer pedido
        </Button>
      }
    />
  );
}

/**
 * The order form of an account that is signed in. It reads the profile (name and phone to
 * confirm) and the saved addresses, 1 + (n + 1) reads, and sends a person who still has to
 * accept the terms through that step and back (PLAN 2.11).
 */
export function SignedInOrder({ base, uid, onOfferChanged }: SignedInOrderProps) {
  const profile = useUserProfile();
  const addresses = useAddresses(uid);
  const { data: list } = useLastReady(addresses, uid);
  const location = useLocation();
  const isOnline = useOnlineStatus();

  if (profile.status === 'ready' && profile.data.needsTermsAcceptance) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to={ROUTES.acceptTerms} replace state={destinationState(from)} />;
  }
  const failure =
    profile.status === 'error' ? profile : addresses.status === 'error' && !list ? addresses : null;
  if (failure) {
    const isOffline = !isOnline || failure.error instanceof OfflineError;
    return (
      <WaitingOrder
        base={base}
        delivery={
          <ErrorState
            title={isOffline ? 'Sin conexión.' : 'No pudimos cargar tus datos.'}
            description="Para seguir con tu pedido necesitamos tu perfil y tus direcciones. Vuelve a intentar en un momento."
            onRetry={() => {
              profile.reload();
              addresses.reload();
            }}
          />
        }
      />
    );
  }
  if (profile.status !== 'ready' || !list) {
    return (
      <WaitingOrder
        base={base}
        delivery={
          <LoadingRegion label="Cargando tus direcciones">
            <Bone className="h-40 rounded-xl" />
          </LoadingRegion>
        }
      />
    );
  }
  return (
    <ReadyOrder
      base={base}
      uid={uid}
      profile={profile.data.profile}
      addresses={list}
      reloadAddresses={addresses.reload}
      onOfferChanged={onOfferChanged}
      // Read again, the profile sends the person through the terms and back to this order.
      onTermsOwed={profile.reload}
    />
  );
}
