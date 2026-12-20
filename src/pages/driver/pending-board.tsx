import { toast } from 'sonner';
import { useState } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { InlineAlert } from '@/components/common/inline-alert';
import { PendingCard } from '@/components/driver/pending-card';
import { Stagger } from '@/components/motion/stagger';
import { RefreshLine } from '@/components/orders/refresh-line';
import type { Order } from '@/domain/orders/order';
import type { Load } from '@/domain/shifts/shift';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import { describeDriverOrderError, isStalePendingError } from '@/features/orders/driver-messages';
import { acceptShortage, shortageMessage } from '@/features/orders/accept-shortage';
import { acceptOrder } from '@/features/orders/order-actions';
import { useLivePendingOrders } from '@/features/orders/use-orders';
import { usePendingOrderNotice } from '@/features/notices/use-notices';
import { useAsyncAction } from '@/lib/use-async-action';
import { useLastSeen } from '@/lib/use-last-seen';
import { useNow } from '@/lib/use-now';
import { useOnlineStatus } from '@/lib/use-online-status';

type PendingBoardProps = {
  distributor: Distributor;
  actor: OrderActor;
  /** False when the distributor is read-only: the list is read, nothing can be accepted. */
  canAccept: boolean;
  /** The load the central approved for this shift: what the cards are checked against. */
  approvedLoad: Load | null;
  /** The order the driver is accepting now; null when somebody else had it already. */
  onAccepting: (orderId: string | null) => void;
};

/**
 * `/reparto` of a driver on an approved shift with nothing in hand (PLAN 4.5): the pending
 * orders, newest first, one filtered and limited query followed live while the tab is visible
 * ("Actualizar" starts it again). The loser of a race is told and the list is read again.
 */
export function PendingBoard(props: PendingBoardProps) {
  const { distributor, actor, canAccept, approvedLoad, onAccepting } = props;
  const orders = useLivePendingOrders(distributor.id);
  usePendingOrderNotice({
    distributorId: distributor.id,
    uid: actor.uid,
    orders,
    canAccept,
    approvedLoad,
  });
  const { data: listed, seenAt } = useLastSeen(orders, distributor.id);
  // Orders the driver was told are gone: hidden at once, before the list says so (the listener
  // may take a while to drop an order this driver may no longer read).
  const [goneIds, setGoneIds] = useState<ReadonlySet<string>>(() => new Set());
  const data = listed && listed.filter((order) => !goneIds.has(order.id));
  const isOnline = useOnlineStatus();
  const now = useNow();
  const { isRunning, run } = useAsyncAction();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const accept = (order: Order) => {
    setProblem(null);
    setAcceptingId(order.id);
    onAccepting(order.id);
    void run(async () => {
      try {
        await acceptOrder(distributor.id, order, actor);
        toast.success('Es tuyo. Ya ves la dirección y el contacto.');
      } catch (error) {
        setProblem(describeDriverOrderError(error));
        if (isStalePendingError(error)) {
          onAccepting(null);
          setGoneIds((current) => new Set([...current, order.id]));
          orders.reload();
        }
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
        error={orders.error}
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
          description="Cuando entre uno, aparece aquí solo. Si dudas, toca Actualizar."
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
                shortage={shortageMessage(acceptShortage(order.lines, approvedLoad))}
              />
            ))}
          </Stagger>
        </section>
      )}
    </div>
  );
}
