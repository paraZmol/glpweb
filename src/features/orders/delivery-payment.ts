import { MAX_CASH_OVERPAY_CENTS } from '../../domain/orders/constants';
import { OrderTransitionError } from '../../domain/orders/errors';
import {
  cashPayment,
  type Payment,
  type PaymentMethod,
  paymentIssue,
} from '../../domain/orders/payment';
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
 * rules apply): Yape and Plin are the total; cash is what the customer handed over, with the
 * change computed here and never typed.
 */
export function readPayment(
  method: PaymentMethod,
  totalCents: number,
  paidWithText: string,
): PaymentRead {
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

/**
 * Whether "Entregado" may be pressed: a way of paying was chosen and, for cash, an amount that
 * covers the total was written or tapped (nothing is filled in beforehand, so a hurried tap
 * never records a payment nobody counted).
 */
export function isPaymentReady(
  method: PaymentMethod | null,
  totalCents: number,
  paidWithText: string,
): boolean {
  return method !== null && readPayment(method, totalCents, paidWithText).ok;
}
