import { useState } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import type { Load } from '@/domain/shifts/shift';
import type { Distributor } from '@/domain/tenancy/types';
import { useAssignedOrderNotice } from '@/features/notices/use-notices';
import { useCarriedOrder } from '@/features/orders/carried-order';
import { useLiveDriverOrders } from '@/features/orders/use-orders';
import { useLastSeen } from '@/lib/use-last-seen';
import { CurrentDelivery } from './current-delivery';
import { PendingBoard } from './pending-board';
import { VanishedOrder } from './vanished-order';

type DeliveryDeskProps = {
  distributor: Distributor;
  uid: string;
  isWritable: boolean;
  approvedLoad: Load | null;
  /** False while paused (PLAN 5.3): the order in hand is still shown, no pending list. */
  takesOrders: boolean;
};

/**
 * A driver on a shift that is out: the order it carries, if it carries one, or else (unless
 * paused) the pending orders it may take. One order at a time: the list is not even read while there is one in
 * hand (PLAN 4.5). The order in hand is followed live: if the central cancels or reassigns it,
 * the screen says so by itself and goes back to the pending list.
 */
export function DeliveryDesk(props: DeliveryDeskProps) {
  const { distributor, uid, isWritable, approvedLoad, takesOrders } = props;
  const carried = useLiveDriverOrders(distributor.id, uid);
  const markAccepting = useAssignedOrderNotice(carried, distributor.id);
  // The order being accepted here: once in hand, its step takes the focus the list let go of.
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const { data: orders, seenAt } = useLastSeen(carried, distributor.id);
  const { vanished, dismiss } = useCarriedOrder(orders?.map((each) => each.id));
  const actor = { uid, role: 'driver' } as const;

  if (carried.status === 'error' && !orders) {
    return (
      <ErrorState
        title="No pudimos cargar tu pedido."
        description="Revisa la señal y vuelve a intentar."
        onRetry={carried.reload}
        error={carried.error}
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
        isRefreshing={carried.status === 'loading'}
        seenAt={seenAt}
        onStale={carried.reload}
        takesFocus={order.id === acceptingId}
      />
    );
  }
  const board = takesOrders ? (
    <PendingBoard
      distributor={distributor}
      actor={actor}
      canAccept={isWritable}
      approvedLoad={approvedLoad}
      onAccepting={(orderId) => {
        markAccepting(orderId);
        setAcceptingId(orderId);
      }}
    />
  ) : null;
  return vanished ? (
    <VanishedOrder
      distributor={distributor}
      uid={uid}
      orderId={vanished}
      onBack={dismiss}
      whenDone={board}
    />
  ) : (
    board
  );
}
