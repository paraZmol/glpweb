import { Button } from '@/components/common/button';
import { NewOrdersNotice } from '@/components/dispatch/new-orders-notice';
import { OrderBoard, OrderBoardSkeleton } from '@/components/dispatch/order-board';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import type { PhoneDraft } from '@/features/orders/use-phone-order';
import { cn } from '@/lib/utils';
import { OrdersSide } from './orders-side';
import type { SideView } from './side-view';
import type { OrdersBoard } from './use-orders-board';

type OrdersBodyProps = {
  distributor: Distributor;
  actor: OrderActor;
  canWrite: boolean;
  board: OrdersBoard;
  draft: PhoneDraft;
  view: SideView;
  /** What the board draws (new orders may be waiting behind the notice) and how many wait. */
  shown: readonly Order[] | null;
  held: number;
  onShowHeld: () => void;
  onOpen: (view: SideView) => void;
  onClose: () => void;
  onPlaced: (orderId: string) => void;
};

/** The board and, beside it, the order that is open or the phone form. */
export function OrdersBody(props: OrdersBodyProps) {
  const { board, view, shown, canWrite, onOpen } = props;
  // On a phone the board is hidden while an order is open: showing the new ones goes back to it.
  const showHeld = () => {
    props.onShowHeld();
    if (view?.kind === 'order' && !window.matchMedia('(min-width: 1024px)').matches)
      props.onClose();
  };
  return (
    <div className="flex flex-col gap-3">
      {/* Outside the board column: on a phone that column is hidden while an order is open,
          and that is exactly when the notice is needed. */}
      <NewOrdersNotice count={props.held} onShow={showHeld} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_28rem]">
        <div className={cn('flex flex-col gap-3', view && 'max-lg:hidden')}>
          {shown ? (
            <OrderBoard
              orders={shown}
              contacts={board.contacts ?? new Map()}
              driverNames={board.driverNames}
              now={board.now}
              selectedId={view?.kind === 'order' ? view.id : null}
              onSelect={(id) => onOpen({ kind: 'order', id })}
              emptyAction={
                canWrite && (
                  <Button variant="line" onClick={() => onOpen({ kind: 'phone' })}>
                    Tomar un pedido por teléfono
                  </Button>
                )
              }
            />
          ) : (
            <OrderBoardSkeleton />
          )}
        </div>
        {/* Taller than the window (the phone form, the log) it scrolls by itself: stuck to the top,
            its end would only be reached at the end of the board. */}
        <div className="lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)] lg:-m-2 lg:max-h-[calc(100dvh-var(--top-inset)-2rem)] lg:overflow-y-auto lg:p-2">
          <OrdersSide
            distributor={props.distributor}
            actor={props.actor}
            canWrite={canWrite}
            board={board}
            draft={props.draft}
            view={view}
            onOpen={onOpen}
            onClose={props.onClose}
            onPlaced={props.onPlaced}
          />
        </div>
      </div>
    </div>
  );
}
