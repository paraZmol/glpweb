import { useState } from 'react';
import { BrandTheme } from '@/components/brand/brand-theme';
import { GasCylinder } from '@/components/brand/gas-cylinder';
import { Button, ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import { isAlive } from '@/domain/orders/status';
import { OfflineError } from '@/domain/tenancy/errors';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { useCustomerOrders } from '@/features/orders/use-orders';
import { ROUTES } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';
import { OrderRow } from './order-row';

const EMPTY_CYLINDER_PX = 72;
/** Orders shown before "Ver más": the query already holds up to 50, so showing more costs nothing. */
const PAGE_SIZE = 10;

export function NoOrders() {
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
export function OrdersOf({
  distributor,
  uid,
  isListed = true,
}: {
  distributor: PublicDistributor;
  uid: string;
  /** False when the distributor stopped being listed: the orders stay, "Pedir lo mismo" goes. */
  isListed?: boolean;
}) {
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
        error={orders.error}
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
            <OrderRow order={current} distributor={distributor} canRepeat={isListed} />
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
              <OrderRow
                key={order.id}
                order={order}
                distributor={distributor}
                canRepeat={isListed}
              />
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
