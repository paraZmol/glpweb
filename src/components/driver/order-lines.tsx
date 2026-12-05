import { formatMoney } from '@/domain/money/format';
import { cylinderCount } from '@/domain/orders/lines';
import type { Order } from '@/domain/orders/order';
import { SALE_MODE_LABEL } from '@/features/orders/order-copy';

/** What the order takes: each line with its quantity and how it is sold, and the total. */
export function OrderLines({ order, withTotal = true }: { order: Order; withTotal?: boolean }) {
  const balloons = cylinderCount(order.lines);
  return (
    <div>
      <ul aria-label="Productos del pedido" className="flex flex-col divide-y-2 divide-border">
        {order.lines.map((line) => (
          <li key={`${line.productId}-${line.saleMode}`} className="py-2.5 first:pt-0">
            <p className="text-lg font-bold wrap-anywhere">
              <span className="tabular-nums">{line.quantity}</span> × {line.name} · {line.brand}
            </p>
            <p className="text-muted-foreground">{SALE_MODE_LABEL[line.saleMode]}</p>
          </li>
        ))}
      </ul>
      {withTotal && (
        <p className="mt-3 flex items-baseline justify-between gap-3 border-t-2 border-foreground pt-3 font-heading text-2xl font-extrabold">
          <span>
            Total{' '}
            <span className="text-base font-bold text-muted-foreground">
              ({balloons} {balloons === 1 ? 'balón' : 'balones'})
            </span>
          </span>
          <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
        </p>
      )}
    </div>
  );
}
