import type { ReactNode } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { groupByStatus } from '@/features/orders/office-board';
import { OFFICE_STATUS_LABEL } from '@/features/orders/office-copy';
import { cn } from '@/lib/utils';
import { OrderBoardRow } from './order-board-row';

export function OrderBoardSkeleton() {
  return (
    <LoadingRegion label="Cargando los pedidos" className="flex flex-col gap-3">
      <Bone className="h-6 w-40" />
      <Bone className="h-24 rounded-lg" />
      <Bone className="h-24 rounded-lg" />
      <Bone className="h-6 w-40" />
      <Bone className="h-24 rounded-lg" />
    </LoadingRegion>
  );
}

type OrderBoardProps = {
  orders: readonly Order[];
  contacts: ReadonlyMap<string, OrderContact>;
  /** Driver names by uid, from the open shifts. */
  driverNames: ReadonlyMap<string, string>;
  now: Date;
  selectedId: string | null;
  onSelect: (orderId: string) => void;
  /** The way to take the first order, shown when the board is empty. */
  emptyAction?: ReactNode;
};

/** The orders in progress grouped by where they stand, the oldest of each on top. */
export function OrderBoard({
  orders,
  contacts,
  driverNames,
  now,
  selectedId,
  onSelect,
  emptyAction,
}: OrderBoardProps) {
  if (orders.length === 0) {
    return (
      <Panel dense>
        <EmptyState
          title="No hay pedidos en curso."
          description="Cuando entre un pedido de la app o tomes uno por teléfono, aparece aquí con su tiempo de espera."
          action={emptyAction}
        />
      </Panel>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {groupByStatus(orders).map(({ status, orders: group }) => (
        <section key={status} aria-labelledby={`grupo-${status}`} className="flex flex-col gap-2.5">
          <h2 id={`grupo-${status}`} className="flex items-baseline gap-2 text-lg font-bold">
            {OFFICE_STATUS_LABEL[status]}
            <span className="text-base font-semibold text-muted-foreground tabular-nums">
              {group.length}
            </span>
          </h2>
          {group.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguno por ahora.</p>
          ) : (
            <ul className={cn('grid gap-2.5', 'xl:grid-cols-2')}>
              {group.map((order) => (
                <li key={order.id}>
                  <OrderBoardRow
                    order={order}
                    contact={contacts.get(order.id)}
                    driverName={order.driverUid ? (driverNames.get(order.driverUid) ?? null) : null}
                    now={now}
                    isSelected={order.id === selectedId}
                    onSelect={() => onSelect(order.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
