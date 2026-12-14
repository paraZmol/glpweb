import { Bike, MapPinCheck, PackageCheck } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { CriticalButton } from '@/components/common/critical-button';
import { InlineAlert } from '@/components/common/inline-alert';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import type { Payment, PaymentMethod } from '@/domain/orders/payment';
import { type DeliveryMove, MOVE_LABELS } from '@/features/orders/delivery-steps';
import { isPaymentReady, readPayment } from '@/features/orders/delivery-payment';
import { cn } from '@/lib/utils';
import { DriverPanel } from './driver-panel';
import { PaymentPanel } from './payment-panel';

const ICONS = { onTheWay: Bike, arrived: MapPinCheck, delivered: PackageCheck } as const;
const PAYMENT_HINT = 'Elige cómo pagó para entregar';
const AFTER_PRESS: Record<DeliveryMove, string> = {
  onTheWay: 'Tu cliente verá que vas en camino.',
  arrived: 'Tu cliente verá que ya llegaste.',
  delivered: 'Al entregar, el pedido se cierra y ya no ves los datos del cliente.',
};

type DeliveryActionProps = {
  order: Order;
  move: DeliveryMove;
  /** Why nothing can be pressed right now (read-only, no connection); null when it can. The payment still shows. */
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
  const [isTyping, setIsTyping] = useState(false);
  const hintId = useId();
  const paymentRef = useRef<HTMLDivElement>(null);
  const isDelivery = move === 'delivered';
  const needsPayment = isDelivery && !isPaymentReady(method, order.totalCents, paidWith);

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
      {isDelivery && (
        <div ref={paymentRef} tabIndex={-1} className="scroll-mt-24 outline-none">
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
              }}
              onPaidWith={(text) => {
                setPaidWith(text);
                setPaymentError(undefined);
              }}
              onTyping={setIsTyping}
            />
          </DriverPanel>
        </div>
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
        {blockedBy && (
          <p id={hintId} className="rounded-lg bg-card px-1 font-semibold">
            {blockedBy}
          </p>
        )}
        {/* The choice may be above the screen: the words that ask for it lead to it. */}
        {!blockedBy && needsPayment && (
          <button
            id={hintId}
            type="button"
            className="press min-h-14 rounded-lg px-1 text-left font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring focus-visible:outline-solid"
            onClick={() => {
              paymentRef.current?.scrollIntoView({ block: 'start' });
              paymentRef.current?.focus({ preventScroll: true });
            }}
          >
            {PAYMENT_HINT}
          </button>
        )}
        <CriticalButton
          icon={ICONS[move]}
          loading={isRunning}
          loadingLabel="Guardando…"
          disabled={blockedBy !== null || needsPayment}
          aria-describedby={blockedBy || needsPayment ? hintId : undefined}
          onClick={press}
        >
          {label}
        </CriticalButton>
      </div>
      <p className="text-[0.9375rem] font-semibold text-muted-foreground">{AFTER_PRESS[move]}</p>
    </>
  );
}
