import { Smartphone } from 'lucide-react';
import type { Order } from '@/domain/orders/order';
import { formatPhone } from '@/domain/tenancy/contact-links';
import { paymentNotice } from '@/features/orders/order-copy';
import { yapePlinDetail, yapePlinMain } from '@/features/orders/payment-copy';
import { ICON_STROKE } from '@/lib/icons';
import { CopyNumber } from './copy-number';

type OrderPaymentProps = {
  order: Pick<Order, 'status'>;
  name: string;
  /** The distributor's Yape/Plin number; null when it gave none or is no longer listed. */
  yapePlinPhone: string | null;
};

/**
 * How an order not yet delivered is paid (docs/legal/avisos-pedidos.md §9.3): at the door,
 * directly to the distributor, with its Yape/Plin number while the order is on its way. Once
 * delivered, `OrderPaid` says how it was paid.
 */
export function OrderPayment({ order, name, yapePlinPhone }: OrderPaymentProps) {
  const isOpen = order.status !== 'cancelled' && order.status !== 'delivered';
  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3">
      <p className="font-semibold">{paymentNotice(name)}</p>
      {isOpen && yapePlinPhone && (
        <div className="flex items-start gap-2.5 rounded-lg bg-flame-soft p-3.5 text-flame-text">
          <Smartphone
            aria-hidden="true"
            className="mt-1 size-5 shrink-0"
            strokeWidth={ICON_STROKE}
          />
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-lg font-bold">
              {/* The number kept on one line. */}
              {yapePlinMain(yapePlinPhone).replace(formatPhone(yapePlinPhone), '')}
              <span className="whitespace-nowrap tabular-nums">{formatPhone(yapePlinPhone)}</span>
            </p>
            <p className="text-[0.9375rem] font-semibold">{yapePlinDetail(name)}</p>
            <CopyNumber phone={yapePlinPhone} />
          </div>
        </div>
      )}
    </div>
  );
}
