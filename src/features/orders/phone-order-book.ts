import { type CustomerCard, customerIdOf } from '../../domain/customers/customer-book';
import type { GeoPoint } from '../../domain/geo/distance';
import { type PhoneOrderForm, phoneOrderPatchOfCard } from './phone-order-form';

// The phone order and the book of customers (PLAN 4.9): what using the card of the number typed
// would change, so the form never overwrites in silence what the staff already wrote.

const TEXT_FIELDS = ['name', 'addressLine', 'reference'] as const;

const samePoint = (a: GeoPoint | null, b: GeoPoint | null): boolean =>
  a === null || b === null ? a === b : a.lat === b.lat && a.lng === b.lng;

/** Whether the card would replace something typed or marked that differs from it. */
export function cardReplacesTyped(form: PhoneOrderForm, card: CustomerCard): boolean {
  const patch = phoneOrderPatchOfCard(card);
  const replacesText = TEXT_FIELDS.some((field) => {
    const next = patch[field];
    const typed = form[field].trim();
    return next !== undefined && typed !== '' && typed !== next;
  });
  const next = patch.point;
  const replacesPoint = next !== undefined && form.point !== null && !samePoint(form.point, next);
  return replacesText || replacesPoint;
}

export interface ReplacedField {
  label: string;
  typed: string;
  fromCard: string;
}

const LABELS = { name: 'Nombre', addressLine: 'Dirección', reference: 'Referencia' } as const;

/** What using the card would replace, before and after: what the question shows. */
export function replacedFields(form: PhoneOrderForm, card: CustomerCard): ReplacedField[] {
  const patch = phoneOrderPatchOfCard(card);
  const texts = TEXT_FIELDS.flatMap((field) => {
    const next = patch[field];
    const typed = form[field].trim();
    return next !== undefined && typed !== '' && typed !== next
      ? [{ label: LABELS[field], typed, fromCard: next }]
      : [];
  });
  const next = patch.point;
  const movesPin = next !== undefined && form.point !== null && !samePoint(form.point, next);
  const pin = { label: 'Punto', typed: 'el que marcaste', fromCard: 'el de la libreta' };
  return movesPin ? [...texts, pin] : texts;
}

/** Whether the form already holds everything the card has (used, or typed the same). */
export function isCardInForm(form: PhoneOrderForm, card: CustomerCard): boolean {
  const patch = phoneOrderPatchOfCard(card);
  const textsIn = TEXT_FIELDS.every(
    (field) => patch[field] === undefined || form[field].trim() === patch[field],
  );
  return textsIn && (patch.point === undefined || samePoint(form.point, patch.point ?? null));
}

/** What the offer calls the card: its name, or the phone when a driver created it at a door. */
export const cardLabel = (card: CustomerCard, phone: string): string => card.name ?? phone;

/** "Usar los datos": what the card fills in, and the record of it (its pin, what it filled). */
export function phoneOrderUseCard(card: CustomerCard): Partial<PhoneOrderForm> {
  const { phone, ...filled } = phoneOrderPatchOfCard(card);
  return { phone, ...filled, cardPoint: card.point, fromCard: filled };
}

/**
 * The mobile typed changes (PLAN 4.9). Another number is another person: whatever a card filled in
 * and nobody edited since is emptied, the pin included, so "Guardar en la libreta" can never keep
 * the data of one card under another number. The same number written otherwise changes nothing.
 */
export function phoneOrderPatchOfPhone(
  form: PhoneOrderForm,
  phone: string,
): Partial<PhoneOrderForm> {
  const before = customerIdOf(form.phone);
  if (before !== null && customerIdOf(phone) === before) return { phone };
  const patch: Partial<PhoneOrderForm> = { phone, cardPoint: null, fromCard: null };
  const filled = form.fromCard;
  if (filled === null) return patch;
  for (const field of TEXT_FIELDS) {
    if (filled[field] !== undefined && form[field] === filled[field]) patch[field] = '';
  }
  const pin = filled.point;
  if (pin !== undefined && samePoint(form.point, pin)) patch.point = null;
  return patch;
}

/**
 * The lookup found the card of `phone`: kept for the rest of the call, also if the card is read
 * again later and is gone. Null when it was already known.
 */
export function phoneOrderCardFound(
  form: PhoneOrderForm,
  phone: string,
): Partial<PhoneOrderForm> | null {
  return form.cardsFound.includes(phone) ? null : { cardsFound: [...form.cardsFound, phone] };
}

/** Whether the card of the mobile typed was found during the call (`PhoneOrderRequest.cardSeen`). */
export function isCardSeen(form: PhoneOrderForm): boolean {
  const phone = customerIdOf(form.phone);
  return phone !== null && form.cardsFound.includes(phone);
}

/** Whether a patch of `phoneOrderPatchOfPhone` emptied something a card had filled in. */
export function clearsCardData(patch: Partial<PhoneOrderForm>): boolean {
  return TEXT_FIELDS.some((field) => field in patch) || 'point' in patch;
}
