import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { BrandTheme } from '@/components/brand/brand-theme';
import { GasCylinder } from '@/components/brand/gas-cylinder';
import { Button, ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { OrderRow } from '@/components/orders/order-row';
import { PageHeader, Panel } from '@/components/layout/page-header';
import { isAlive } from '@/domain/orders/status';
import { OfflineError } from '@/domain/tenancy/errors';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { useAccount } from '@/features/account/account-context';
import {
  recallOrderDistributor,
  rememberOrderDistributor,
} from '@/features/orders/last-distributor';
import { useCustomerOrders } from '@/features/orders/use-orders';
import { useDistributorBySlug } from '@/features/tenancy/use-distributor-by-slug';
import { usePageTitle } from '@/lib/page-title';
import { DISTRIBUTOR_PARAM, ROUTES } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';

const EMPTY_CYLINDER_PX = 72;
/** Orders shown before "Ver más": the query already holds up to 50, so showing more costs nothing. */
const PAGE_SIZE = 10;

function NoOrders() {
  return (
    <Panel className="lg:max-w-2xl">
      <EmptyState
        symbol={<GasCylinder weightKg={15} tone="mono" height={EMPTY_CYLINDER_PX} />}
        title="Todavía no tienes pedidos."
        description="Cuando hagas el primero, aparece aquí con su estado y su total."
        action={
          <ButtonLink to={ROUTES.customerHome} variant="ink">
            Ir al inicio
          </ButtonLink>
        }
      />
    </Panel>
  );
}

/** The orders of the customer at one distributor: the one in progress first, then the history. */
function OrdersOf({ distributor, uid }: { distributor: PublicDistributor; uid: string }) {
  const orders = useCustomerOrders(distributor.id, uid);
  const isOnline = useOnlineStatus();
  const [shown, setShown] = useState(PAGE_SIZE);

  if (orders.status === 'error') {
    const isOffline = !isOnline || orders.error instanceof OfflineError;
    return (
      <ErrorState
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar tus pedidos.'}
        description="Vuelve a intentar en un momento."
        onRetry={orders.reload}
        className="rounded-lg"
      />
    );
  }
  if (orders.status !== 'ready') {
    return (
      <LoadingRegion label="Cargando tus pedidos" className="flex flex-col gap-4">
        <Bone className="h-40 rounded-xl" />
        <Bone className="h-28 rounded-xl" />
      </LoadingRegion>
    );
  }
  const current = orders.data.find((order) => isAlive(order.status));
  const history = orders.data.filter((order) => order !== current);
  if (!current && history.length === 0) return <NoOrders />;
  return (
    <BrandTheme color={distributor.brandColor} className="flex flex-col gap-8 lg:max-w-3xl">
      {current && (
        <section aria-labelledby="en-curso" className="flex flex-col gap-3">
          <h2 id="en-curso" className="text-2xl font-extrabold">
            Tu pedido en curso
          </h2>
          <Panel>
            <OrderRow order={current} distributor={distributor} />
          </Panel>
        </section>
      )}
      {history.length > 0 && (
        <section aria-labelledby="historial" className="flex flex-col gap-3">
          <h2 id="historial" className="text-2xl font-extrabold">
            Pedidos anteriores
          </h2>
          <Panel className="divide-y">
            {history.slice(0, shown).map((order) => (
              <OrderRow key={order.id} order={order} distributor={distributor} />
            ))}
          </Panel>
          {history.length > shown && (
            <Button
              variant="line"
              className="self-start"
              onClick={() => setShown(shown + PAGE_SIZE)}
            >
              Ver más pedidos
            </Button>
          )}
        </section>
      )}
    </BrandTheme>
  );
}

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
  const found = useDistributorBySlug(slug);
  const distributor = found.status === 'ready' ? found.data : null;
  const knownSlug = distributor?.slug;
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
          className="rounded-lg"
        />
      ) : distributor ? (
        <OrdersOf distributor={distributor} uid={session.uid} />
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
