import { useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState } from '@/components/common/state-views';
import { OrderDetail } from '@/components/dispatch/order-detail';
import { Panel } from '@/components/layout/page-header';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import type { PhoneDraft } from '@/features/orders/use-phone-order';
import type { Distributor } from '@/domain/tenancy/types';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';
import { driverOptions } from '@/features/shifts/dispatch-drivers';
import { shortOrderId } from '@/features/orders/office-board';
import { toast } from 'sonner';
import { PhoneOrderSide } from './phone-order-side';
import type { SideView } from './side-view';
import type { OrdersBoard } from './use-orders-board';

type OrdersSideProps = {
  distributor: Distributor;
  actor: OrderActor;
  canWrite: boolean;
  board: OrdersBoard;
  draft: PhoneDraft;
  view: SideView;
  onOpen: (view: SideView) => void;
  onClose: () => void;
  /** The phone order was registered: the draft is over and the board may let it in. */
  onPlaced: (orderId: string) => void;
};

function Missing({ notice, onClose }: { notice: string | null; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {notice && <InlineAlert tone="error">{notice}</InlineAlert>}
      <EmptyState
        title="Este pedido ya no está en curso."
        description="Se entregó, se canceló o alguien más lo cambió. El tablero ya se actualizó."
        action={
          <Button variant="line" onClick={onClose}>
            Volver al tablero
          </Button>
        }
      />
    </div>
  );
}

/** The right side of the board: the order that is open, the phone form, or a hint. */
export function OrdersSide({
  distributor,
  actor,
  canWrite,
  board,
  draft,
  view,
  onOpen,
  onClose,
  onPlaced,
}: OrdersSideProps) {
  // Why the last change of an order was refused: kept here because the order may leave the board.
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null);
  if (view === null) {
    return (
      <Panel dense className="max-lg:hidden">
        <EmptyState
          title="Elige un pedido."
          description="Aquí ves a quién va, qué lleva y su bitácora, y lo asignas o lo cancelas."
        />
      </Panel>
    );
  }
  if (view.kind === 'phone') {
    return (
      <Panel dense>
        <PhoneOrderSide
          distributor={distributor}
          authorUid={actor.uid}
          products={board.products}
          draft={draft}
          onDiscard={onClose}
          onPlaced={(orderId, isCardGone) => {
            toast.success(`Registraste el pedido ${shortOrderId(orderId)}.`);
            // Legal §3b: the card is not saved again without the person's yes. Stays until closed.
            if (isCardGone) {
              toast.warning(PHONE_BOOK_COPY.cardGone, { duration: Infinity, closeButton: true });
            }
            onPlaced(orderId);
            onOpen({ kind: 'order', id: orderId });
          }}
        />
      </Panel>
    );
  }
  const order: Order | undefined = board.orders?.find((o) => o.id === view.id);
  const notice = refused?.id === view.id ? refused.text : null;
  return (
    <Panel dense>
      {(!board.orders || (!order && board.isRefreshing)) && (
        <LoadingRegion label="Cargando el pedido" className="flex flex-col gap-3">
          <Bone className="h-8 w-48" />
          <Bone className="h-40 rounded-lg" />
        </LoadingRegion>
      )}
      {board.orders && !order && !board.isRefreshing && (
        <Missing notice={notice} onClose={onClose} />
      )}
      {order && (
        <OrderDetail
          key={order.id}
          distributorId={distributor.id}
          order={order}
          contact={board.contacts?.get(order.id)}
          contactFailed={board.contactsFailed}
          actor={actor}
          canWrite={canWrite}
          drivers={driverOptions(board.shifts ?? [], board.orders ?? [], order).filter(
            (option) => option.driverUid !== order.driverUid,
          )}
          driverNames={board.driverNames}
          now={board.now}
          onClose={onClose}
          onChanged={(problem) => {
            // The board listens: whatever came of it shows by itself.
            setRefused(problem ? { id: order.id, text: problem } : null);
          }}
        />
      )}
    </Panel>
  );
}
