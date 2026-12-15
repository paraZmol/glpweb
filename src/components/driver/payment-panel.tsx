import { Banknote, Check, Smartphone } from 'lucide-react';
import { useId, useState } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { FieldError } from '@/components/common/text-field';
import { formatMoney } from '@/domain/money/format';
import type { PaymentMethod } from '@/domain/orders/payment';
import { cashShortcuts, PAYMENT_LABELS, readPayment } from '@/features/orders/delivery-payment';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { parseMoneyCents } from '@/domain/money/parse';

const CHOICE = cn(
  'press flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-lg font-bold min-[400px]:px-3',
  'inset-ring-2 inset-ring-foreground',
);
// The chosen method is solid ink with a tick (never colour alone); the colour change is not
// animated so it is never caught half-way, which reads as a disabled button.
const CHOSEN = 'bg-foreground text-background transition-none';
const OTHER = 'bg-card text-foreground motion-instant';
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
  /** The amount field has the focus (the number pad may cover the screen). */
  onTyping?: (isTyping: boolean) => void;
};

/** "¿Cómo pagó?": the frozen total is never typed; cash asks only what was handed over. */
export function PaymentPanel(props: PaymentPanelProps) {
  const { totalCents, currency, method, paidWith, error, onMethod, onPaidWith, onTyping } = props;
  const [hasLeftField, setHasLeftField] = useState(false);
  const id = useId();
  const handed = parseMoneyCents(paidWith);
  // An amount that does not work is told once the person leaves the field, not while writing.
  const read =
    method === 'cash' && paidWith.trim() !== '' ? readPayment(method, totalCents, paidWith) : null;
  const shownError = error ?? (hasLeftField && read && !read.ok ? read.message : undefined);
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
            className={cn(CHOICE, option === method ? CHOSEN : OTHER)}
            onClick={() => onMethod(option)}
          >
            {option === method && (
              <Check aria-hidden="true" className="size-5 shrink-0" strokeWidth={3} />
            )}
            {option === 'cash' ? (
              <Banknote
                aria-hidden="true"
                className="hidden size-5 min-[400px]:block"
                strokeWidth={ICON_STROKE}
              />
            ) : (
              <Smartphone
                aria-hidden="true"
                className="hidden size-5 min-[400px]:block"
                strokeWidth={ICON_STROKE}
              />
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
                className="press min-h-12 rounded-lg px-4 font-bold tabular-nums motion-instant inset-ring-2 inset-ring-foreground"
                onClick={() => onPaidWith((cents / 100).toFixed(2))}
              >
                {cents === totalCents ? 'Justo' : formatMoney(cents, currency)}
              </button>
            ))}
          </div>
          <div className="relative w-full max-w-60 scroll-mb-40">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-4 flex items-center font-heading text-2xl font-extrabold text-muted-foreground"
            >
              S/
            </span>
            <input
              id={`${id}-paid`}
              inputMode="decimal"
              autoComplete="off"
              value={paidWith}
              aria-invalid={shownError ? true : undefined}
              onChange={(event) => onPaidWith(event.target.value)}
              onFocus={() => {
                setHasLeftField(false);
                onTyping?.(true);
              }}
              onBlur={() => {
                setHasLeftField(true);
                onTyping?.(false);
              }}
              className="h-14 w-full rounded-lg border-2 border-foreground bg-card pr-4 pl-12 font-heading text-2xl font-extrabold tabular-nums outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
          </div>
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
      {shownError && <FieldError id={`${id}-error`}>{shownError}</FieldError>}
    </div>
  );
}
