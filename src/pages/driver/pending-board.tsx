import { toast } from 'sonner';
import { useState } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { InlineAlert } from '@/components/common/inline-alert';
import { PendingCard } from '@/components/driver/pending-card';
import { Stagger } from '@/components/motion/stagger';
import { RefreshLine } from '@/components/orders/refresh-line';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import { describeDriverOrderError, isStalePendingError } from '@/features/orders/driver-messages';
import { acceptOrder } from '@/features/orders/order-actions';
import { usePendingOrders } from '@/features/orders/use-orders';
import { useAsyncAction } from '@/lib/use-async-action';
import { useLastSeen } from '@/lib/use-last-seen';
import { useNow } from '@/lib/use-now';
import { useOnlineStatus } from '@/lib/use-online-status';

type PendingBoardProps = {
  distributor: Distributor;
  actor: OrderActor;
  /** False when the distributor is read-only: the list is read, nothing can be accepted. */
  canAccept: boolean;
  /** The order was accepted: the screen reads what the driver carries again. */
  onAccepted: () => void;
};

/**
 * `/reparto` of a driver on an approved shift with nothing in hand (PLAN 4.5): the pending
 * orders, newest first, one filtered and limited query that is read again with "Actualizar" and
 * on coming back to the tab. The loser of a race is told and the list is read again.
 */
export function PendingBoard({ distributor, actor, canAccept, onAccepted }: PendingBoardProps) {
  const orders = usePendingOrders(distributor.id);
  const { data, seenAt } = useLastSeen(orders, distributor.id);
  const isOnline = useOnlineStatus();
  const now = useNow();
  const { isRunning, run } = useAsyncAction();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const accept = (order: Order) => {
    setProblem(null);
    setAcceptingId(order.id);
    void run(async () => {
      try {
        await acceptOrder(distributor.id, order, actor);
        toast.success('Es tuyo. Ya ves la dirección y el contacto.');
        onAccepted();
      } catch (error) {
        setProblem(describeDriverOrderError(error));
        if (isStalePendingError(error)) orders.reload();
      } finally {
        setAcceptingId(null);
      }
    });
  };

  if (orders.status === 'error' && !data) {
    return (
      <ErrorState
        title="No pudimos cargar los pedidos."
        description="Revisa la señal y vuelve a intentar."
        onRetry={orders.reload}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  if (!data) {
    return (
      <LoadingRegion label="Cargando los pedidos" className="flex max-w-2xl flex-col gap-4">
        <Bone className="h-56 w-full rounded-lg" />
        <Bone className="h-56 w-full rounded-lg" />
      </LoadingRegion>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5 lg:max-w-5xl">
      <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={orders.reload} />
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {!isOnline && canAccept && (
        <InlineAlert tone="info">
          Sin conexión: para aceptar un pedido necesitas internet.
        </InlineAlert>
      )}
      {data.length === 0 ? (
        <EmptyState
          title="No hay pedidos por tomar."
          description="Cuando entre uno, aparece aquí. Toca Actualizar para ver si ya hay."
        />
      ) : (
        <section aria-label="Pedidos por tomar">
          <Stagger
            as="ul"
            className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-6"
            itemClassName="flex"
          >
            {data.map((order) => (
              <PendingCard
                key={order.id}
                order={order}
                plant={distributor.plant}
                now={now}
                onAccept={canAccept ? () => accept(order) : null}
                isAccepting={acceptingId === order.id}
                isLocked={isRunning || !isOnline}
              />
            ))}
          </Stagger>
        </section>
      )}
    </div>
  );
}
