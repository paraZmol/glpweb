import { Banknote, Smartphone } from 'lucide-react';
import { useId } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { FieldError } from '@/components/common/text-field';
import { formatMoney } from '@/domain/money/format';
import type { PaymentMethod } from '@/domain/orders/payment';
import { cashShortcuts, PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { parseMoneyCents } from '@/domain/money/parse';

const CHOICE = cn(
  'press flex min-h-14 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-lg font-bold motion-instant',
  'inset-ring-2 inset-ring-foreground aria-checked:bg-foreground aria-checked:text-background',
);
const METHODS = ['cash', 'yape', 'plin'] as const satisfies readonly PaymentMethod[];

type PaymentPanelProps = {
  totalCents: number;
  currency: string;
  method: PaymentMethod | null;
  /** What the customer handed over, as typed. */
  paidWith: string;
  error?: string;
  onMethod: (method: PaymentMethod) => void;
  onPaidWith: (text: string) => void;
};

/** "¿Cómo pagó?": the frozen total is never typed; cash asks only what was handed over. */
export function PaymentPanel(props: PaymentPanelProps) {
  const { totalCents, currency, method, paidWith, error, onMethod, onPaidWith } = props;
  const id = useId();
  const handed = parseMoneyCents(paidWith);
  const change = method === 'cash' && handed !== null ? handed - totalCents : null;
  return (
    <div
      className="flex flex-col gap-4"
      data-invalid={error ? 'true' : undefined}
      tabIndex={error ? -1 : undefined}
    >
      <p id={id} className="text-xl font-extrabold">
        ¿Cómo pagó {formatMoney(totalCents, currency)}?
      </p>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-3">
        {METHODS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === method}
            className={CHOICE}
            onClick={() => onMethod(option)}
          >
            {option === 'cash' ? (
              <Banknote aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
            ) : (
              <Smartphone aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
            )}
            {PAYMENT_LABELS[option]}
          </button>
        ))}
      </div>
      {method === 'cash' && (
        <div className="flex flex-col gap-3">
          <label htmlFor={`${id}-paid`} className="text-lg font-bold">
            ¿Con cuánto pagó?
          </label>
          <div className="flex flex-wrap gap-2">
            {cashShortcuts(totalCents).map((cents) => (
              <button
                key={cents}
                type="button"
                className="press min-h-12 rounded-lg px-4 font-bold tabular-nums motion-instant inset-ring-2 inset-ring-foreground/40"
                onClick={() => onPaidWith((cents / 100).toFixed(2))}
              >
                {cents === totalCents ? 'Justo' : formatMoney(cents, currency)}
              </button>
            ))}
          </div>
          <input
            id={`${id}-paid`}
            inputMode="decimal"
            autoComplete="off"
            value={paidWith}
            aria-invalid={error ? true : undefined}
            onChange={(event) => onPaidWith(event.target.value)}
            className="h-14 w-full max-w-60 rounded-lg border-2 border-foreground bg-card px-4 font-heading text-2xl font-extrabold tabular-nums outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <p aria-live="polite" className="text-lg font-bold tabular-nums">
            {change !== null && change >= 0 ? `Vuelto: ${formatMoney(change, currency)}` : '\u00a0'}
          </p>
        </div>
      )}
      {(method === 'yape' || method === 'plin') && (
        <InlineAlert tone="info">
          Mira en la pantalla del cliente que el pago de {formatMoney(totalCents, currency)} salió
          bien, antes de entregar.
        </InlineAlert>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
