import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { NoOrders, OrdersOf } from '@/components/orders/order-history';
import { PageHeader } from '@/components/layout/page-header';
import { useAccount } from '@/features/account/account-context';
import {
  recallOrderDistributor,
  rememberOrderDistributor,
} from '@/features/orders/last-distributor';
import { distributorOfLink, useDistributorLink } from '@/features/tenancy/use-distributor-link';
import { usePageTitle } from '@/lib/page-title';
import { DISTRIBUTOR_PARAM } from '@/lib/routes';

/**
 * `/pedidos` (PLAN 4.6). Orders live under each distributor, and nothing says which ones the
 * person has: the distributor comes from `?d=` or from the last one seen in this visit. One read
 * per order (up to 50), plus 2 for the distributor.
 */
export function CustomerOrdersPage() {
  usePageTitle('Tus pedidos');
  const { session } = useAccount();
  const [params] = useSearchParams();
  const slug = params.get(DISTRIBUTOR_PARAM) ?? recallOrderDistributor() ?? '';
  const found = useDistributorLink(slug);
  const resolved = found.status === 'ready' ? distributorOfLink(found.data, slug) : null;
  const distributor = resolved?.distributor ?? null;
  // An unlisted distributor is not remembered: its stand-in is not worth coming back to.
  const knownSlug = resolved?.isListed ? distributor?.slug : undefined;
  useEffect(() => {
    if (knownSlug) rememberOrderDistributor(knownSlug);
  }, [knownSlug]);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Tus pedidos."
        lead="Aquí vas a seguir el que viene en camino y repetir el de siempre."
      />
      {slug === '' ? (
        <NoOrders />
      ) : found.status === 'error' ? (
        <ErrorState
          title="No pudimos cargar tus pedidos."
          description="Vuelve a intentar en un momento."
          onRetry={found.reload}
          error={found.error}
          className="rounded-lg"
        />
      ) : distributor ? (
        <OrdersOf distributor={distributor} uid={session.uid} isListed={resolved?.isListed} />
      ) : found.status === 'loading' ? (
        <LoadingRegion label="Cargando tus pedidos">
          <Bone className="h-40 rounded-xl" />
        </LoadingRegion>
      ) : (
        <NoOrders />
      )}
    </div>
  );
}
