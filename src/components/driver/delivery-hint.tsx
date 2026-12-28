import { ArrowUp } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { type RefObject, useId } from 'react';
import { Button } from '@/components/common/button';
import { deliveryWaitCountdown } from '@/features/orders/driver-messages';
import { ICON_STROKE } from '@/lib/icons';

type DeliveryHintProps = {
  /** The id "Entregado" is described by. */
  id: string;
  reason: string;
  /** Seconds of the 30 s wait still to count, shown after the reason; null when it is not waiting. */
  waitLeft: number | null;
  /** The "Cobro" section, when what is missing is the payment: the hint then takes the driver to it. */
  payment: RefObject<HTMLElement | null> | null;
};

// Secondary to "Entregado" (solid): card-white with the thin contour, 56 px, never faint.
const GO =
  'h-auto min-h-14 w-full justify-between gap-3 rounded-lg px-4 py-2 text-left text-base whitespace-normal';

/** Why "Entregado" cannot be pressed yet, next to it; when it is the payment, a way to it. */
export function DeliveryHint({ id, reason, waitLeft, payment }: DeliveryHintProps) {
  const goId = useId();
  const isReduced = useReducedMotion() ?? false;
  if (payment === null) {
    return (
      <p id={id} className="px-1 font-semibold">
        {reason}
        {waitLeft !== null && (
          <span role="timer" className="tabular-nums">
            {' '}
            {deliveryWaitCountdown(waitLeft)}
          </span>
        )}
      </p>
    );
  }
  // At 360 px the payment can sit screens above: it is brought clear of the header
  // (`scroll-padding-top`) and the keyboard lands on its first control.
  const go = () => {
    const panel = payment.current;
    if (!panel) return;
    panel.scrollIntoView({ block: 'start', behavior: isReduced ? 'auto' : 'smooth' });
    panel.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
  };
  return (
    <Button
      variant="line"
      size="lg"
      className={GO}
      aria-labelledby={goId}
      aria-describedby={id}
      onClick={go}
    >
      <span id={id} className="font-semibold">
        {reason}
      </span>
      <span
        id={goId}
        className="inline-flex shrink-0 items-center gap-1.5 underline underline-offset-4"
      >
        Ir al cobro
        <ArrowUp aria-hidden="true" strokeWidth={ICON_STROKE} />
      </span>
    </Button>
  );
}
