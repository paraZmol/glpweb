import { ReceiptText } from 'lucide-react';
import type { Payment } from '@/domain/orders/payment';
import { paidRows, receiptNotice } from '@/features/orders/payment-copy';
import { ICON_STROKE } from '@/lib/icons';

type OrderPaidProps = { payment: Payment; currency: string; name: string };

/**
 * How a delivered order was paid (docs/legal/avisos-pedidos.md §9.4): total, what was paid with
 * and the change, as rows; then who gives the receipt. It goes above the optional rating.
 */
export function OrderPaid({ payment, currency, name }: OrderPaidProps) {
  return (
    <section aria-label="Pago" className="flex flex-col gap-2">
      <dl className="flex flex-col divide-y rounded-lg bg-muted px-4">
        {paidRows(payment, currency).map((row) => (
          <div key={row.term} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{row.term}</dt>
            <dd className="font-semibold tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-start gap-2 text-[0.9375rem] text-muted-foreground">
        <ReceiptText
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0"
          strokeWidth={ICON_STROKE}
        />
        <span>{receiptNotice(name)}</span>
      </p>
    </section>
  );
}
