import { Banknote, Check, type LucideProps, Smartphone } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { FieldError } from '@/components/common/text-field';
import { formatMoney } from '@/domain/money/format';
import { allowedPaymentMethods, type PaymentMethod } from '@/domain/orders/payment';
import { cashShortcuts, checkCash, PAYMENT_LABELS } from '@/features/orders/delivery-payment';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { useCountInView } from './use-count-in-view';
import { YapePlinNotice } from './yape-plin-notice';

// Chips size by content (flex-auto): the chosen one gains a tick and needs room at 360–390 px.
const CHOICE = cn(
  'press flex min-h-14 min-w-0 flex-auto items-center justify-center gap-2 rounded-lg px-3 text-lg font-bold',
  'inset-ring-2 inset-ring-foreground',
);
// Chosen: solid ink with a tick (never colour alone), not animated (half-way reads disabled).
const CHOSEN = 'bg-foreground text-background transition-none';
const OTHER = 'bg-card text-foreground motion-instant';
const BLUR_SETTLE_MS = 250; // the sticky bar returns on blur: let a tap on "Justo" land first

function MethodIcon({ method, ...props }: { method: PaymentMethod } & LucideProps) {
  return method === 'cash' ? <Banknote {...props} /> : <Smartphone {...props} />;
}

type PaymentPanelProps = {
  totalCents: number;
  currency: string;
  /** The distributor's Yape/Plin number (null when it gave none: only cash) and its name. */
  yapePlin: { phone: string | null; distributorName: string };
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
  const { totalCents, currency, yapePlin, method, paidWith, error } = props;
  const { onMethod, onPaidWith, onTyping } = props;
  const [hasLeftField, setHasLeftField] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  const id = useId();
  const countRef = useCountInView<HTMLParagraphElement>(`${id}-paid`);
  const cash = method === 'cash' ? checkCash(totalCents, paidWith, currency) : null;
  // Short or too much is counted live, like the change; text that is no amount waits for the
  // person to leave the field, not while writing.
  const notAmount = hasLeftField && cash?.status === 'notAmount' ? cash.message : undefined;
  const shownError = error ?? notAmount;
  const isCashWrong = cash?.status === 'short' || cash?.status === 'tooMuch';
  const methods = allowedPaymentMethods(yapePlin.phone); // no number: only cash (PLAN §11)
  return (
    <div
      className="flex flex-col gap-4"
      data-invalid={error ? 'true' : undefined}
      tabIndex={error ? -1 : undefined}
    >
      <p id={id} className="text-xl font-extrabold">
        ¿Cómo pagó {formatMoney(totalCents, currency)}?
      </p>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-2 min-[400px]:gap-3">
        {methods.map((option) => (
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
            <MethodIcon
              method={option}
              aria-hidden="true"
              className="hidden size-5 min-[400px]:block"
              strokeWidth={ICON_STROKE}
            />
            {PAYMENT_LABELS[option]}
          </button>
        ))}
      </div>
      {yapePlin.phone === null && <YapePlinNotice {...yapePlin} />}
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
          <div className="relative w-full max-w-60">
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
              aria-invalid={shownError || isCashWrong ? true : undefined}
              aria-describedby={cn(`${id}-count`, shownError && `${id}-error`)}
              onChange={(event) => onPaidWith(event.target.value)}
              onFocus={() => {
                clearTimeout(blurTimer.current);
                setHasLeftField(false);
                onTyping?.(true);
              }}
              onBlur={() => {
                setHasLeftField(true);
                blurTimer.current = setTimeout(() => onTyping?.(false), BLUR_SETTLE_MS);
              }}
              className="h-14 w-full scroll-mb-40 rounded-lg border-2 border-foreground bg-card pr-4 pl-12 font-heading text-2xl font-extrabold tabular-nums outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
          </div>
          <p
            ref={countRef}
            id={`${id}-count`}
            aria-live="polite"
            className={cn('text-lg font-bold tabular-nums', isCashWrong && 'text-destructive')}
          >
            {cash?.status === 'ok'
              ? `Vuelto: ${formatMoney(cash.changeCents, currency)}`
              : isCashWrong
                ? cash.message
                : '\u00a0'}
          </p>
        </div>
      )}
      {method !== null && method !== 'cash' && <YapePlinNotice {...yapePlin} />}
      {shownError && <FieldError id={`${id}-error`}>{shownError}</FieldError>}
    </div>
  );
}
