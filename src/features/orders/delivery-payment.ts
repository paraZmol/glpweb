import { MAX_CASH_OVERPAY_CENTS } from '../../domain/orders/constants';
import { OrderTransitionError } from '../../domain/orders/errors';
import {
  cashPayment,
  type Payment,
  type PaymentMethod,
  paymentIssue,
  paymentMethodAllowed,
} from '../../domain/orders/payment';
import { formatMoney } from '../../domain/money/format';
import { parseMoneyCents } from '../../domain/money/parse';
import { describeOrderError } from './order-messages';

/** How each way of paying is called at the door. */
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
};

/** Bills a customer hands over, in cents: S/ 10, 20, 50, 100 and 200. */
const BILLS_CENTS = [1000, 2000, 5000, 10_000, 20_000];
const MAX_BILL_SHORTCUTS = 3;

/**
 * Amounts offered as shortcuts for "con cuánto pagó": the exact total first, then the smallest
 * bills that cover it without passing the overpayment the domain accepts. Cents, ascending.
 */
export function cashShortcuts(totalCents: number): number[] {
  const bills = BILLS_CENTS.filter(
    (bill) => bill > totalCents && bill - totalCents <= MAX_CASH_OVERPAY_CENTS,
  );
  return [totalCents, ...bills.slice(0, MAX_BILL_SHORTCUTS)];
}

export type PaymentRead = { ok: true; payment: Payment } | { ok: false; message: string };

const NOT_AN_AMOUNT = 'Escribe cuánto te dio, en soles. Por ejemplo, 50 o 50.50.';

/**
 * The payment the driver recorded, checked with the domain's own rule (the same the security
 * rules apply): Yape and Plin are the total, and only at a distributor with a Yape/Plin number
 * (`yapePlinPhone`, PLAN §11 2026-12-16); cash is what the customer handed over, with the change
 * computed here and never typed.
 */
export function readPayment(
  method: PaymentMethod,
  totalCents: number,
  paidWithText: string,
  yapePlinPhone: string | null,
): PaymentRead {
  if (!paymentMethodAllowed(method, yapePlinPhone)) {
    return { ok: false, message: describeOrderError(new OrderTransitionError('noYapePlin')) };
  }
  let payment: Payment;
  if (method === 'cash') {
    const paidWith = parseMoneyCents(paidWithText);
    if (paidWith === null) return { ok: false, message: NOT_AN_AMOUNT };
    payment = cashPayment(totalCents, paidWith);
  } else {
    payment = { method, amountCents: totalCents };
  }
  const issue = paymentIssue(payment, totalCents);
  if (issue) return { ok: false, message: describeOrderError(new OrderTransitionError(issue)) };
  return { ok: true, payment };
}

/** What the cash typed so far amounts to: nothing yet, not an amount, short, too much, or the change. */
export type CashCheck =
  | { status: 'empty' }
  | { status: 'notAmount' | 'short' | 'tooMuch'; message: string }
  | { status: 'ok'; changeCents: number };

/**
 * The cash handed over against the total, said the way the driver counts it: how much is
 * missing, or that the change is beyond what the domain accepts (MAX_CASH_OVERPAY_CENTS).
 */
export function checkCash(totalCents: number, paidWithText: string, currency: string): CashCheck {
  if (paidWithText.trim() === '') return { status: 'empty' };
  const handed = parseMoneyCents(paidWithText);
  if (handed === null) return { status: 'notAmount', message: NOT_AN_AMOUNT };
  const money = (cents: number) => formatMoney(cents, currency);
  if (handed < totalCents) {
    // What was handed is already in the field; the symbol and the figure never split (\u00A0).
    const missing = money(totalCents - handed).replace(' ', '\u00A0');
    return { status: 'short', message: `No alcanza: faltan ${missing}.` };
  }
  if (handed - totalCents > MAX_CASH_OVERPAY_CENTS) {
    const cap = money(MAX_CASH_OVERPAY_CENTS);
    return {
      status: 'tooMuch',
      message: `Revisa el monto: con ${money(handed)} el vuelto pasa de ${cap}.`,
    };
  }
  return { status: 'ok', changeCents: handed - totalCents };
}

const HINTS = {
  noMethod: 'Elige cómo pagó para entregar',
  noCash: 'Escribe con cuánto pagó para entregar',
  badCash: 'Corrige con cuánto pagó para entregar',
} as const;

/**
 * Why "Entregado" cannot be pressed yet because of the payment, or null when it can: the
 * reason always names the real cause (no way chosen, no amount, an amount that does not work).
 */
export function paymentHint(
  method: PaymentMethod | null,
  totalCents: number,
  paidWithText: string,
  yapePlinPhone: string | null,
): string | null {
  if (method === null) return HINTS.noMethod;
  const read = readPayment(method, totalCents, paidWithText, yapePlinPhone);
  if (read.ok) return null;
  if (method !== 'cash') return read.message;
  return paidWithText.trim() === '' ? HINTS.noCash : HINTS.badCash;
}

/**
 * Whether "Entregado" may be pressed: a way of paying was chosen and, for cash, an amount that
 * covers the total was written or tapped (nothing is filled in beforehand, so a hurried tap
 * never records a payment nobody counted).
 */
export function isPaymentReady(
  method: PaymentMethod | null,
  totalCents: number,
  paidWithText: string,
  yapePlinPhone: string | null,
): boolean {
  return paymentHint(method, totalCents, paidWithText, yapePlinPhone) === null;
}
