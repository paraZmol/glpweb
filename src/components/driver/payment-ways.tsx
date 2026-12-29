import { Check } from 'lucide-react';
import type { PaymentMethod } from '@/domain/orders/payment';
import { PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { MethodIcon } from './method-icon';

// In a row while the three fit their room (measured in rem: it follows the system text), sized by
// content, the chosen one gaining its tick. When they do not fit, one column of equal rows with
// the tick in a place kept for it at the left: nothing moves under the finger, and no lone way
// across the whole width reads as the main one (field-tester 2026-12-29).
const WAYS = 'flex flex-col gap-2 @min-[15rem]:flex-row @min-[21rem]:gap-3';
const CHOICE = cn(
  'press relative flex min-h-14 min-w-0 flex-auto items-center justify-center gap-2 rounded-lg px-3 text-lg font-bold',
  'inset-ring-2 inset-ring-foreground',
);
const TICK = 'absolute left-4 size-5 shrink-0 @min-[15rem]:static';
// Chosen: solid ink with a tick (never colour alone), not animated (half-way reads disabled).
const CHOSEN = 'bg-foreground text-background transition-none';
const OTHER = 'bg-card text-foreground motion-instant';

type PaymentWaysProps = {
  /** The id of the question ("¿Cómo pagó S/ …?") that names the group. */
  labelledBy: string;
  methods: readonly PaymentMethod[];
  chosen: PaymentMethod | null;
  /** What "Ir al cobro" brings into view while no amount is asked for. */
  isFix: boolean;
  onChoose: (method: PaymentMethod) => void;
};

/** The ways of paying, one to choose: cash, Yape, Plin (only those the distributor takes). */
export function PaymentWays({ labelledBy, methods, chosen, isFix, onChoose }: PaymentWaysProps) {
  return (
    <div className="@container">
      <div
        role="radiogroup"
        aria-labelledby={labelledBy}
        data-payment-fix={isFix || undefined}
        className={WAYS}
      >
        {methods.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === chosen}
            className={cn(CHOICE, option === chosen ? CHOSEN : OTHER)}
            onClick={() => onChoose(option)}
          >
            {option === chosen && <Check aria-hidden="true" className={TICK} strokeWidth={3} />}
            <MethodIcon
              method={option}
              aria-hidden="true"
              className="hidden size-5 @min-[21rem]:block"
              strokeWidth={ICON_STROKE}
            />
            {PAYMENT_LABELS[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
