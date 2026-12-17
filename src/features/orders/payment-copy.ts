import { formatMoney } from '../../domain/money/format';
import type { Payment } from '../../domain/orders/payment';
import { formatPhone } from '../../domain/tenancy/contact-links';
import { PAYMENT_LABELS } from './delivery-payment';

// What the customer reads about paying in its order (docs/legal/avisos-pedidos.md §9.3, §9.4),
// as written there. `[Distribuidora]` is the name of the distributor.

/** §9.3, only when the distributor gave a number: the main line, with the number to pay to. */
export const yapePlinMain = (phone: string) => `Paga con Yape o Plin: ${formatPhone(phone)}`;

/** §9.3: the smaller line under it. Hornilla does not collect nor receive that money. */
export const yapePlinDetail = (name: string) =>
  `El pago va directo a ${name}, no a Hornilla. Confirma el número con el repartidor antes de pagar.`;

/** What "Copiar número" answers. */
export const NUMBER_COPIED = 'Número copiado.';
export const copyFailed = (phone: string) =>
  `No pudimos copiarlo. Anota el número: ${formatPhone(phone)}.`;

/**
 * §9.4: how a delivered order was paid, as rows of term and value. Cash says what was handed over
 * and the change; Yape and Plin, only the method.
 */
export function paidRows(payment: Payment, currency: string): { term: string; value: string }[] {
  const money = (cents: number) => formatMoney(cents, currency);
  const total = { term: 'Total', value: money(payment.amountCents) };
  if (payment.method !== 'cash') {
    return [total, { term: 'Pagaste con', value: PAYMENT_LABELS[payment.method] }];
  }
  return [
    total,
    { term: 'Pagaste con', value: money(payment.paidWithCents) },
    { term: 'Vuelto', value: money(payment.changeCents) },
  ];
}

/** §9.4: Hornilla issues no receipt; the distributor does. */
export const receiptNotice = (name: string) =>
  `Pide tu comprobante a ${name}. Hornilla no emite boleta ni factura.`;
