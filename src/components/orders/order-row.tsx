import { StateChip, type SystemState } from '@/components/common/state-chip';
import { TextLink } from '@/components/common/text-link';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import { isAlive, type OrderStatus } from '@/domain/orders/status';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { STATUS_COPY } from '@/features/orders/order-copy';
import { formatDateTime } from '@/lib/format-date';
import { customerOrderPath } from '@/lib/routes';
import { RepeatOrderButton } from './repeat-order-button';

const CHIP_OF: Record<OrderStatus, SystemState> = {
  pending: 'paused',
  assigned: 'busy',
  onTheWay: 'busy',
  arrived: 'busy',
  delivered: 'free',
  cancelled: 'danger',
};
const SHOWN_LINES = 2;

/** "2 × Balón 10 kg · Marca Uno" and, when there are more lines, how many are left out. */
export function summaryOf(order: Pick<Order, 'lines'>): string {
  const shown = order.lines
    .slice(0, SHOWN_LINES)
    .map((line) => `${line.quantity} × ${line.name} · ${line.brand}`);
  const more = order.lines.length - SHOWN_LINES;
  return more > 0 ? `${shown.join(', ')} y ${more} más` : shown.join(', ');
}

type OrderRowProps = {
  order: Order;
  distributor: { id: string; slug: string };
};

/** One order of the list: when, how it ended or where it is, what, how much, and its ways on. */
export function OrderRow({ order, distributor }: OrderRowProps) {
  return (
    <article className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StateChip state={CHIP_OF[order.status]}>{STATUS_COPY[order.status].headline}</StateChip>
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatDateTime(order.createdAt, DEFAULT_TIMEZONE)}
        </p>
      </div>
      <p className="font-semibold wrap-anywhere">{summaryOf(order)}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-heading text-xl font-extrabold tabular-nums">
          {formatMoney(order.totalCents, order.currency)}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <TextLink to={customerOrderPath(order.id, distributor.slug)}>
            {isAlive(order.status) ? 'Ver seguimiento' : 'Ver pedido'}
            <span className="sr-only">
              {' '}
              del {formatDateTime(order.createdAt, DEFAULT_TIMEZONE)}
            </span>
          </TextLink>
          {!isAlive(order.status) && (
            <RepeatOrderButton distributor={distributor} lines={order.lines} />
          )}
        </div>
      </div>
    </article>
  );
}
