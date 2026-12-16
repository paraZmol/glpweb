import { Bike, MapPinCheck, PackageCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { CriticalButton } from '@/components/common/critical-button';
import { InlineAlert } from '@/components/common/inline-alert';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import { hasYapePlin, type Payment, type PaymentMethod } from '@/domain/orders/payment';
import { type DeliveryMove, MOVE_LABELS } from '@/features/orders/delivery-steps';
import { paymentHint, readPayment } from '@/features/orders/delivery-payment';
import {
  DELIVERY_OPEN_ANNOUNCEMENT,
  DELIVERY_WAIT_REASON,
  deliveryWaitCountdown,
  deliveryWaitLabel,
} from '@/features/orders/driver-messages';
import { useDeliveryWait } from '@/features/orders/use-delivery-wait';
import { cn } from '@/lib/utils';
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
  /** The distributor's Yape/Plin number, shown when the customer pays that way; null for none. */
  yapePlin: { phone: string | null; distributorName: string };
  move: DeliveryMove;
  /** Why nothing can be pressed right now (read-only, no connection); null when it can. The payment still shows. */
  blockedBy: string | null;
  /** When "Entregado" was last refused as too soon: the wait starts again from it. */
  refusedAt: Date | null;
  isRunning: boolean;
  /** What the last press answered when it failed. */
  error: string | null;
  onAdvance: (to: 'onTheWay' | 'arrived') => void;
  onDeliver: (payment: Payment) => void;
};

/** The one button of the order, and the way of paying that the last step asks for. */
export function DeliveryAction(props: DeliveryActionProps) {
  const { order, yapePlin, move, blockedBy, refusedAt, isRunning, error } = props;
  const { onAdvance, onDeliver } = props;
  const phone = hasYapePlin(yapePlin.phone) ? yapePlin.phone : null;
  // Without a Yape/Plin number cash is the only way (PLAN §11, 2026-12-16): already chosen.
  const [method, setMethod] = useState<PaymentMethod | null>(phone === null ? 'cash' : null);
  const [paidWith, setPaidWith] = useState('');
  const [paymentError, setPaymentError] = useState<string | undefined>();
  const [isTyping, setIsTyping] = useState(false);
  const hintId = useId();
  const isDelivery = move === 'delivered';
  const paymentReason = isDelivery ? paymentHint(method, order.totalCents, paidWith, phone) : null;
  const needsPayment = paymentReason !== null;
  // PLAN 5.4: "Entregado" opens 30 s after "Ya llegué"; the button waits instead of being refused.
  const { secondsLeft: waitLeft, hasOpened } = useDeliveryWait(
    isDelivery ? order.arrivedAt : null,
    refusedAt,
  );
  const isWaiting = waitLeft > 0;
  const reason = blockedBy ?? (isWaiting ? DELIVERY_WAIT_REASON : paymentReason);

  const press = () => {
    if (move !== 'delivered') return onAdvance(move);
    if (method === null) return undefined;
    const read = readPayment(method, order.totalCents, paidWith, phone);
    if (!read.ok) return setPaymentError(read.message);
    return onDeliver(read.payment);
  };
  const label = !isDelivery
    ? MOVE_LABELS[move]
    : isWaiting
      ? deliveryWaitLabel(waitLeft)
      : `${MOVE_LABELS[move]} · ${formatMoney(order.totalCents, order.currency)}`;

  return (
    <>
      {isDelivery && (
        <DriverPanel label="Cobro">
          <PaymentPanel
            totalCents={order.totalCents}
            currency={order.currency}
            yapePlin={{ ...yapePlin, phone }}
            method={method}
            paidWith={paidWith}
            error={paymentError}
            onMethod={(next) => {
              setMethod(next);
              setPaymentError(undefined);
            }}
            onPaidWith={(text) => {
              setPaidWith(text);
              setPaymentError(undefined);
            }}
            onTyping={setIsTyping}
          />
        </DriverPanel>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {/* With the number pad open the button stops following the screen, so the change stays in view. */}
      <div
        className={cn(
          'z-10 flex flex-col gap-2 lg:static',
          !isTyping &&
            'sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] bg-background pt-2 pb-1 lg:bg-transparent',
        )}
      >
        {reason && (
          <p id={hintId} className="rounded-lg bg-card px-1 font-semibold">
            {reason}
            {isWaiting && blockedBy === null && (
              <span role="timer" className="tabular-nums">
                {' '}
                {deliveryWaitCountdown(waitLeft)}
              </span>
            )}
          </p>
        )}
        {/* No fill nor motion: the seconds are text, and the end is said once (polite). */}
        {isDelivery && (
          <p aria-live="polite" className="sr-only">
            {hasOpened && !isWaiting ? DELIVERY_OPEN_ANNOUNCEMENT : ''}
          </p>
        )}
        <CriticalButton
          icon={ICONS[move]}
          loading={isRunning}
          loadingLabel="Guardando…"
          disabled={blockedBy !== null || needsPayment || isWaiting}
          // While it waits it keeps the focus, and the line above says why and for how long.
          focusableWhenDisabled={isWaiting}
          aria-describedby={reason ? hintId : undefined}
          onClick={press}
        >
          {label}
        </CriticalButton>
      </div>
      <p className="text-[0.9375rem] font-semibold text-muted-foreground">{AFTER_PRESS[move]}</p>
    </>
  );
}
