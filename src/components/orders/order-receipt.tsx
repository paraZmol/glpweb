import { formatMoney } from '@/domain/money/format';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { savedCents } from '@/domain/orders/lines';
import { SALE_MODE_LABEL } from '@/features/orders/order-copy';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { formatPhone } from '@/domain/tenancy/contact-links';
import { formatDayTime } from '@/lib/format-date';
import { LineOffer, LinePrice, OrderSaving } from './line-offer';
import { OrderLineNotices } from './order-notices';
import { OrderPayment } from './order-payment';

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
  /** `yapePlinPhone` only while the distributor is listed (its phones are hidden otherwise). */
  distributor: Pick<PublicDistributor, 'name'> & { yapePlinPhone?: string | null };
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
        {order.lines.map((line, index) => (
          // A "lleva X, paga Y" pair repeats product and way of buying: the place tells them apart.
          <li key={`${line.productId}-${line.saleMode}-${index}`} className="flex gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold wrap-anywhere">
                {line.quantity} × {line.name} · {line.brand}
              </p>
              <p className="text-sm text-muted-foreground">
                {SALE_MODE_LABEL[line.saleMode]} · {line.weightKg} kg ·{' '}
                {formatMoney(line.unitPriceCents, order.currency)} cada uno
              </p>
              <LineOffer line={line} currency={order.currency} />
            </div>
            <LinePrice line={line} currency={order.currency} />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between border-t pt-3 font-heading text-2xl font-extrabold">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
      </p>
      <OrderSaving
        discountCents={savedCents(order.lines)}
        currency={order.currency}
        className="mt-1"
      />
      {/* Delivered and paid, how it was paid goes with the status, above the rating. */}
      {!(order.status === 'delivered' && order.payment) && (
        <OrderPayment
          order={order}
          name={distributor.name}
          yapePlinPhone={distributor.yapePlinPhone ?? null}
        />
      )}
      {order.status !== 'delivered' && order.status !== 'cancelled' && (
        <p className="mt-2 font-semibold">
          Tiempo estimado: unos {order.promisedMinutes} minutos (referencia, no garantía)
        </p>
      )}
      <dl className="mt-2 divide-y">
        <Fact term="Hecho">{formatDayTime(order.createdAt, DEFAULT_TIMEZONE)}</Fact>
        {contact && (
          <>
            <Fact term="Recibe">
              {contact.customerName} · {formatPhone(contact.customerPhone)}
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
      <OrderLineNotices
        hasRefill={order.lines.some((line) => line.saleMode === 'refill')}
        hasFull={order.lines.some((line) => line.saleMode === 'full')}
      />
    </div>
  );
}
