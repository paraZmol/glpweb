import { useRef, useState } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState } from '@/components/common/state-views';
import { OrderDetail } from '@/components/dispatch/order-detail';
import { Panel } from '@/components/layout/page-header';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import type { PhoneDraft } from '@/features/orders/use-phone-order';
import type { Distributor } from '@/domain/tenancy/types';
import { driverOptions } from '@/features/shifts/dispatch-drivers';
import { announcePlaced, Missing } from './orders-side-parts';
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
  // The order just taken by phone: its title takes the keyboard from the form it replaces (and
  // from «Entendido» of the notice that may come with it), so it is not left on the page.
  const [placedId, setPlacedId] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Forgotten once another order opens or the side closes (the step to it may still be on its way).
  if (placedId && view?.kind !== 'phone' && view?.id !== placedId) setPlacedId(null);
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
            const onUnderstood = () => titleRef.current?.focus();
            announcePlaced({ orderId, isCardGone, onUnderstood });
            setPlacedId(orderId);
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
          titleRef={titleRef}
          takesFocus={order.id === placedId}
          onChanged={(problem) => {
            // The board listens: whatever came of it shows by itself.
            setRefused(problem ? { id: order.id, text: problem } : null);
          }}
        />
      )}
    </Panel>
  );
}
