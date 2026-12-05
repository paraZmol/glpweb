import { Bike, MapPinCheck, PackageCheck } from 'lucide-react';
import { useState } from 'react';
import { CriticalButton } from '@/components/common/critical-button';
import { InlineAlert } from '@/components/common/inline-alert';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import type { Payment, PaymentMethod } from '@/domain/orders/payment';
import { type DeliveryMove, MOVE_LABELS } from '@/features/orders/delivery-steps';
import { readPayment } from '@/features/orders/delivery-payment';
import { DriverPanel } from './driver-panel';
import { PaymentPanel } from './payment-panel';

const ICONS = { onTheWay: Bike, arrived: MapPinCheck, delivered: PackageCheck } as const;
const AFTER_PRESS: Record<DeliveryMove, string> = {
  onTheWay: 'Tu cliente verá que vas en camino.',
  arrived: 'Tu cliente verá que ya llegaste.',
  delivered: 'Al entregar, el pedido se cierra y ya no ves los datos del cliente.',
};

type DeliveryActionProps = {
  order: Order;
  move: DeliveryMove;
  /** Why nothing can be pressed right now (read-only, no connection); null when it can. */
  blockedBy: string | null;
  isRunning: boolean;
  /** What the last press answered when it failed. */
  error: string | null;
  onAdvance: (to: 'onTheWay' | 'arrived') => void;
  onDeliver: (payment: Payment) => void;
};

/** The one button of the order, and the way of paying that the last step asks for. */
export function DeliveryAction(props: DeliveryActionProps) {
  const { order, move, blockedBy, isRunning, error, onAdvance, onDeliver } = props;
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [paidWith, setPaidWith] = useState('');
  const [paymentError, setPaymentError] = useState<string | undefined>();
  const isDelivery = move === 'delivered';

  const press = () => {
    if (move !== 'delivered') return onAdvance(move);
    if (method === null) return undefined;
    const read = readPayment(method, order.totalCents, paidWith);
    if (!read.ok) return setPaymentError(read.message);
    return onDeliver(read.payment);
  };
  const label = isDelivery
    ? `${MOVE_LABELS[move]} · ${formatMoney(order.totalCents, order.currency)}`
    : MOVE_LABELS[move];

  return (
    <>
      {isDelivery && !blockedBy && (
        <DriverPanel label="Cobro">
          <PaymentPanel
            totalCents={order.totalCents}
            currency={order.currency}
            method={method}
            paidWith={paidWith}
            error={paymentError}
            onMethod={(next) => {
              setMethod(next);
              setPaymentError(undefined);
              if (next === 'cash' && paidWith === '')
                setPaidWith((order.totalCents / 100).toFixed(2));
            }}
            onPaidWith={(text) => {
              setPaidWith(text);
              setPaymentError(undefined);
            }}
          />
        </DriverPanel>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {blockedBy ? (
        <InlineAlert tone="info">{blockedBy}</InlineAlert>
      ) : (
        <div className="sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] z-10 lg:static">
          <CriticalButton
            icon={ICONS[move]}
            loading={isRunning}
            loadingLabel="Guardando…"
            disabled={isDelivery && method === null}
            onClick={press}
          >
            {label}
          </CriticalButton>
        </div>
      )}
      <p className="text-[0.9375rem] font-semibold text-muted-foreground">{AFTER_PRESS[move]}</p>
    </>
  );
}
