import { formatMoney } from '@/domain/money/format';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { formatDateTime } from '@/lib/format-date';

const MODE_NAME = { refill: 'Recarga', full: 'Balón completo' } as const;

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 lg:flex-row lg:gap-4">
      <dt className="text-sm font-semibold text-muted-foreground lg:w-32 lg:shrink-0">{term}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

type OrderReceiptProps = {
  order: Order;
  /** Null while it loads or when the account may not read it any more. */
  contact: OrderContact | null;
  distributor: Pick<PublicDistributor, 'name'>;
};

/**
 * The order as it was saved (docs/legal/avisos-pedidos.md §2): every line with its brand,
 * weight, way of buying, quantity and price, the total, how it is paid, when, and where it goes.
 * Nothing is recalculated: the lines and the total are the frozen ones.
 */
export function OrderReceipt({ order, contact, distributor }: OrderReceiptProps) {
  return (
    <div>
      <ul aria-label="Productos del pedido" className="flex flex-col divide-y">
        {order.lines.map((line) => (
          <li
            key={`${line.productId}-${line.saleMode}-${line.unitPriceCents}`}
            className="flex gap-3 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold wrap-anywhere">
                {line.quantity} × {line.name} · {line.brand}
              </p>
              <p className="text-sm text-muted-foreground">
                {MODE_NAME[line.saleMode]} · {line.weightKg} kg ·{' '}
                {formatMoney(line.unitPriceCents, order.currency)} c/u
              </p>
            </div>
            <p className="font-heading font-bold tabular-nums">
              {formatMoney(line.unitPriceCents * line.quantity, order.currency)}
            </p>
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between border-t pt-3 font-heading text-2xl font-extrabold">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
      </p>
      <ul className="mt-3 flex flex-col gap-1 border-t pt-3 font-semibold">
        <li>Pago: al recibir, directamente a {distributor.name}</li>
        {order.status !== 'delivered' && order.status !== 'cancelled' && (
          <li>Tiempo estimado: unos {order.promisedMinutes} minutos (referencia, no garantía)</li>
        )}
      </ul>
      <dl className="mt-2 divide-y">
        <Fact term="Hecho el">{formatDateTime(order.createdAt, DEFAULT_TIMEZONE)}</Fact>
        {contact && (
          <>
            <Fact term="Recibe">
              {contact.customerName} · {contact.customerPhone}
            </Fact>
            <Fact term="Dirección">
              {contact.address.line}
              {contact.address.reference && (
                <span className="block text-muted-foreground">{contact.address.reference}</span>
              )}
            </Fact>
          </>
        )}
      </dl>
    </div>
  );
}
