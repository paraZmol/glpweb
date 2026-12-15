import { Clock, MapPinOff } from 'lucide-react';
import { formatMoney } from '@/domain/money/format';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { ageMinutes, describeWait, isLate, shortOrderId } from '@/features/orders/office-board';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { OrderStatusChip } from './order-status-chip';

type OrderBoardRowProps = {
  order: Order;
  contact: OrderContact | undefined;
  /** Name of the driver carrying it, when it has one. */
  driverName: string | null;
  now: Date;
  isSelected: boolean;
  onSelect: () => void;
};

/** One order of the board: who, where to, what, how much and how long it has been waiting. */
export function OrderBoardRow({
  order,
  contact,
  driverName,
  now,
  isSelected,
  onSelect,
}: OrderBoardRowProps) {
  const late = isLate(order, now);
  const cylinders = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      className={cn(
        'press flex w-full flex-col gap-1.5 rounded-lg p-3.5 text-left transition-colors motion-fast',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
        isSelected
          ? 'bg-primary-soft inset-ring-2 inset-ring-primary'
          : 'bg-card inset-ring-[1.5px] inset-ring-border hover:bg-muted',
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-heading font-bold tabular-nums">
          {shortOrderId(order.id)}
          <OrderStatusChip status={order.status} isLate={late} />
        </span>
        <span className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
          <Clock aria-hidden="true" className="size-4" strokeWidth={ICON_STROKE} />
          <span>{describeWait(ageMinutes(order, now), order.promisedMinutes)}</span>
        </span>
      </span>
      <span className="font-semibold wrap-anywhere">{contact?.customerName ?? 'Cliente'}</span>
      {contact && (
        <span className="line-clamp-1 text-sm wrap-anywhere">{contact.address.line}</span>
      )}
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted-foreground">
        <span className="tabular-nums">
          {cylinders} {cylinders === 1 ? 'balón' : 'balones'}
          {driverName && ` · ${driverName}`}
        </span>
        <span className="font-heading font-bold text-foreground tabular-nums">
          {formatMoney(order.totalCents, order.currency)}
        </span>
      </span>
      {order.outsideCoverage && (
        <span className="flex items-center gap-1.5 text-sm font-semibold text-state-danger-text">
          <MapPinOff aria-hidden="true" className="size-4" strokeWidth={ICON_STROKE} />
          Fuera de tu zona
        </span>
      )}
    </button>
  );
}
