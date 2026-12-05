import { Button } from '@/components/common/button';
import { NewOrdersNotice } from '@/components/dispatch/new-orders-notice';
import { OrderBoard, OrderBoardSkeleton } from '@/components/dispatch/order-board';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import type { PhoneDraft } from '@/features/orders/use-phone-order';
import { cn } from '@/lib/utils';
import { OrdersSide, type SideView } from './orders-side';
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
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_28rem]">
      <div className={cn('flex flex-col gap-3', view && 'max-lg:hidden')}>
        <NewOrdersNotice count={props.held} onShow={props.onShowHeld} />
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
      <div className="lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)]">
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
  );
}
