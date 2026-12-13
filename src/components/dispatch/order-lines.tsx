import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import { LineOffer, LinePrice, OrderSaving } from '@/components/orders/line-offer';
import { savedCents } from '@/domain/orders/lines';
import { SALE_MODE_LABEL } from '@/features/orders/order-copy';

/** What the order holds, one line per product and way of buying, and its frozen total. */
export function OrderLines({ order }: { order: Pick<Order, 'lines' | 'totalCents' | 'currency'> }) {
  return (
    <div>
      <ul aria-label="Productos del pedido" className="flex flex-col divide-y">
        {order.lines.map((line, index) => (
          <li key={`${line.productId}-${line.saleMode}-${index}`} className="flex gap-3 py-2.5">
            <div className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-semibold">
                {line.quantity} × {line.name} · {line.brand}
              </span>
              <span className="block text-sm text-muted-foreground">
                {SALE_MODE_LABEL[line.saleMode]}
              </span>
              <LineOffer line={line} currency={order.currency} />
            </div>
            <LinePrice line={line} currency={order.currency} />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between border-t pt-3 font-heading text-xl font-extrabold">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
      </p>
      <OrderSaving
        discountCents={savedCents(order.lines)}
        currency={order.currency}
        className="mt-1"
      />
    </div>
  );
}
