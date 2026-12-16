import { formatMoney } from '../../domain/money/format';
import type { Payment } from '../../domain/orders/payment';
import { formatPhone } from '../../domain/tenancy/contact-links';
import { PAYMENT_LABELS } from './delivery-payment';

// What the customer reads about paying in its order (docs/legal/avisos-pedidos.md §9.3, §9.4),
// as written there. `[Distribuidora]` is the name of the distributor.

/** §9.3, only when the distributor gave a number: the order is still in progress. */
export const yapePlinNotice = (phone: string, name: string) =>
  `Puedes pagar con Yape o Plin al ${formatPhone(phone)}. Pagas directo a ${name}: Hornilla no cobra ni recibe ese dinero. Confirma el número con el repartidor antes de pagar.`;

/** §9.4: how a delivered order was paid. Cash says what was handed over, the total and the change. */
export function paidNotice(payment: Payment, currency: string): string {
  if (payment.method !== 'cash') return `Pagaste con ${PAYMENT_LABELS[payment.method]}.`;
  const money = (cents: number) => formatMoney(cents, currency);
  return `Pagaste con ${money(payment.paidWithCents)}. Total ${money(payment.amountCents)}. Vuelto ${money(payment.changeCents)}.`;
}

/** §9.4: Hornilla issues no receipt; the distributor does. */
export const receiptNotice = (name: string) =>
  `Pide tu comprobante a ${name}. Hornilla no emite boleta ni factura.`;
