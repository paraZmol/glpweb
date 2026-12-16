import { ReceiptText, Smartphone } from 'lucide-react';
import type { Order } from '@/domain/orders/order';
import { paymentNotice } from '@/features/orders/order-copy';
import { paidNotice, receiptNotice, yapePlinNotice } from '@/features/orders/payment-copy';
import { ICON_STROKE } from '@/lib/icons';

type OrderPaymentProps = {
  order: Pick<Order, 'status' | 'payment' | 'currency'>;
  name: string;
  /** The distributor's Yape/Plin number; null when it gave none or is no longer listed. */
  yapePlinPhone: string | null;
};

/**
 * How the order is paid (docs/legal/avisos-pedidos.md §9.3, §9.4): at the door, directly to the
 * distributor, with its Yape/Plin number while the order is on its way; once delivered, how it
 * was paid and who gives the receipt.
 */
export function OrderPayment({ order, name, yapePlinPhone }: OrderPaymentProps) {
  if (order.status === 'delivered' && order.payment) {
    return (
      <div className="mt-3 flex flex-col gap-2 border-t pt-3">
        <p className="font-semibold tabular-nums">{paidNotice(order.payment, order.currency)}</p>
        <p className="flex items-start gap-2 text-[0.9375rem] text-muted-foreground">
          <ReceiptText
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
            strokeWidth={ICON_STROKE}
          />
          <span>{receiptNotice(name)}</span>
        </p>
      </div>
    );
  }
  const isOpen = order.status !== 'cancelled' && order.status !== 'delivered';
  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3">
      <p className="font-semibold">{paymentNotice(name)}</p>
      {isOpen && yapePlinPhone && (
        <p className="flex items-start gap-2.5 rounded-lg bg-flame-soft p-3.5 text-[0.9375rem] font-semibold text-flame-text">
          <Smartphone
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0"
            strokeWidth={ICON_STROKE}
          />
          <span className="tabular-nums">{yapePlinNotice(yapePlinPhone, name)}</span>
        </p>
      )}
    </div>
  );
}
