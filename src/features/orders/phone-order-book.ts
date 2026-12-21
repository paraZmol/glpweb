import type { CustomerCard } from '../../domain/customers/customer-book';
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
