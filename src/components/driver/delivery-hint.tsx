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

// Secondary to "Entregado" (solid): card-white with the thin contour, 56 px, never faint. The
// reason takes the whole width and "Ir al cobro" goes under it when both do not fit on one line:
// beside it, it squeezed the reason into three lines at a large system text (ux-reviewer).
const GO = [
  'h-auto min-h-14 w-full justify-start rounded-lg px-4 py-2 text-left text-base whitespace-normal',
  '[&>span:first-child]:flex-wrap [&>span:first-child]:gap-x-3 [&>span:first-child]:gap-y-1',
].join(' ');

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
  // At 360 px the payment can sit screens above. What is missing or wrong (the ways, or the amount
  // with what it says) is brought whole between the header and the bar (`scroll-padding` on
  // `html` counts both) and the keyboard lands on it: the amount field, else the chosen or first way.
  const go = () => {
    const fix = payment.current?.querySelector<HTMLElement>('[data-payment-fix]');
    if (!fix) return;
    fix.scrollIntoView({ block: 'nearest', behavior: isReduced ? 'auto' : 'smooth' });
    const control =
      fix.querySelector<HTMLElement>('input, [aria-checked="true"]') ??
      fix.querySelector<HTMLElement>('[role="radio"]');
    control?.focus({ preventScroll: true });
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
