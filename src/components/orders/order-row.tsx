import { StateChip, type SystemState } from '@/components/common/state-chip';
import { TextLink } from '@/components/common/text-link';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import { isAlive, type OrderStatus } from '@/domain/orders/status';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { STATUS_COPY } from '@/features/orders/order-copy';
import { formatDateTime, formatDayTime } from '@/lib/format-date';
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

const MODE_NAME = { refill: 'recarga', full: 'balón completo' } as const;

/** "2 × Balón 10 kg · Marca Uno" and, apart, whether it is a refill or the cylinder itself. */
export function lineText(line: Order['lines'][number]): string {
  return `${line.quantity} × ${line.name} · ${line.brand}`;
}

/** The first lines of the order, one per row, and how many are left out. */
function OrderLines({ lines }: Pick<Order, 'lines'>) {
  const more = lines.length - SHOWN_LINES;
  return (
    <ul className="flex flex-col gap-1">
      {lines.slice(0, SHOWN_LINES).map((line) => (
        <li key={`${line.productId}-${line.saleMode}`} className="wrap-anywhere">
          <span className="font-semibold">{lineText(line)}</span>
          <span className="text-sm text-muted-foreground"> · {MODE_NAME[line.saleMode]}</span>
        </li>
      ))}
      {more > 0 && <li className="text-sm text-muted-foreground">y {more} más</li>}
    </ul>
  );
}

type OrderRowProps = {
  order: Order;
  distributor: { id: string; slug: string };
  /** False for a distributor no longer listed: there is nothing to order again from. */
  canRepeat?: boolean;
};

/** One order of the list: when, how it ended or where it is, what, how much, and its ways on. */
export function OrderRow({ order, distributor, canRepeat = true }: OrderRowProps) {
  return (
    <article className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StateChip state={CHIP_OF[order.status]}>{STATUS_COPY[order.status].headline}</StateChip>
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatDayTime(order.createdAt, DEFAULT_TIMEZONE)}
        </p>
      </div>
      <OrderLines lines={order.lines} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-heading text-xl font-extrabold tabular-nums">
          {formatMoney(order.totalCents, order.currency)}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <TextLink
            to={customerOrderPath(order.id, distributor.slug)}
            className="inline-flex min-h-11 items-center"
          >
            {isAlive(order.status) ? 'Ver seguimiento' : 'Ver pedido'}
            <span className="sr-only">
              {' '}
              del {formatDateTime(order.createdAt, DEFAULT_TIMEZONE)}
            </span>
          </TextLink>
          {canRepeat && !isAlive(order.status) && (
            <RepeatOrderButton distributor={distributor} lines={order.lines} />
          )}
        </div>
      </div>
    </article>
  );
}
