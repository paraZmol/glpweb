import { useEffect, useId, useRef, useState } from 'react';
import { FieldError } from '@/components/common/text-field';
import { formatMoney } from '@/domain/money/format';
import { allowedPaymentMethods, type PaymentMethod } from '@/domain/orders/payment';
import { checkCash } from '@/features/orders/delivery-payment';
import { cn } from '@/lib/utils';
import { CashShortcuts } from './cash-shortcuts';
import { PaymentWays } from './payment-ways';
import { useCountInView } from './use-count-in-view';
import { YapePlinNotice } from './yape-plin-notice';

const BLUR_SETTLE_MS = 250; // the sticky bar returns on blur: let a tap on "Justo" land first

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
  const amountRef = useCountInView<HTMLDivElement>(`${id}-paid`);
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
        {/* "S/" never parts from its figure at the end of a line. */}
        ¿Cómo pagó <span className="whitespace-nowrap">{formatMoney(totalCents, currency)}?</span>
      </p>
      <PaymentWays
        labelledBy={id}
        methods={methods}
        chosen={method}
        isFix={method !== 'cash'}
        onChoose={onMethod}
      />
      {yapePlin.phone === null && <YapePlinNotice {...yapePlin} />}
      {method === 'cash' && (
        <div data-payment-fix className="flex flex-col gap-3">
          <label htmlFor={`${id}-paid`} className="text-lg font-bold">
            ¿Con cuánto pagó?
          </label>
          <CashShortcuts totalCents={totalCents} currency={currency} onPick={onPaidWith} />
          {/* The amount and what it says, kept in view as one (`useCountInView`). */}
          <div ref={amountRef} className="flex flex-col gap-3">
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
        </div>
      )}
      {method !== null && method !== 'cash' && <YapePlinNotice {...yapePlin} />}
      {shownError && <FieldError id={`${id}-error`}>{shownError}</FieldError>}
    </div>
  );
}
