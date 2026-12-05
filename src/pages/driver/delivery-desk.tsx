import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import type { Distributor } from '@/domain/tenancy/types';
import { useDriverOrders } from '@/features/orders/use-orders';
import { useLastReady } from '@/lib/use-last-ready';
import { CurrentDelivery } from './current-delivery';
import { PendingBoard } from './pending-board';

type DeliveryDeskProps = { distributor: Distributor; uid: string; isWritable: boolean };

/**
 * A driver on an approved shift: the order it carries, if it carries one, or else the pending
 * orders it may take. One order at a time: the list is not even read while there is one in
 * hand (PLAN 4.5). Delivering or accepting reads this again, so the screen follows the work.
 */
export function DeliveryDesk({ distributor, uid, isWritable }: DeliveryDeskProps) {
  const carried = useDriverOrders(distributor.id, uid);
  const { data: orders, isRefreshing } = useLastReady(carried, distributor.id);
  const actor = { uid, role: 'driver' } as const;

  if (carried.status === 'error' && !orders) {
    return (
      <ErrorState
        title="No pudimos cargar tu pedido."
        description="Revisa la señal y vuelve a intentar."
        onRetry={carried.reload}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  if (!orders) {
    return (
      <LoadingRegion label="Cargando tu reparto" className="flex max-w-2xl flex-col gap-4">
        <Bone className="h-64 w-full rounded-lg" />
      </LoadingRegion>
    );
  }
  const [order] = orders;
  if (order) {
    return (
      <CurrentDelivery
        key={order.id}
        order={order}
        distributor={distributor}
        actor={actor}
        isWritable={isWritable}
        isRefreshing={isRefreshing}
        onChanged={carried.reload}
      />
    );
  }
  return (
    <PendingBoard
      distributor={distributor}
      actor={actor}
      canAccept={isWritable}
      onAccepted={carried.reload}
    />
  );
}
