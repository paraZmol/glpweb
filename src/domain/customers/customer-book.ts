// The distributor's book of customers (PLAN 4.9, user 2026-12-21): who phones, where they live
// and the point a driver saved at their door, so the next call fills itself in. One card per
// phone number; firebase/firestore.rules (`customers`) holds the same conditions.
import { type GeoPoint, isValidGeoPoint } from '../geo/distance';
import type { ContactDetails } from '../orders/contact';
import type { Order } from '../orders/order';
import { isWithDriver } from '../orders/status';
import { isValidPeruvianMobile, normalizePeruvianMobile } from '../tenancy/contact';
import { DomainError } from '../tenancy/errors';
import {
  checkPhone,
  checkVisibleText,
  type FieldIssue,
  type Validated,
} from '../tenancy/field-checks';
import { OFFICE_ROLES, type MemberRole } from '../tenancy/types';

/** Same caps as the contact of an order (`orderContacts`): a card fills that contact in. */
export const CUSTOMER_NAME_MAX_LENGTH = 80;
export const CUSTOMER_ADDRESS_MAX_LENGTH = 160;
export const CUSTOMER_REFERENCE_MAX_LENGTH = 160;

/** A page of the book: the rules cap 50. */
export const CUSTOMERS_QUERY_LIMIT = 50;

/** Who reads, writes and deletes the cards. A driver only saves the point at a door. */
export const BOOK_KEEPER_ROLES = OFFICE_ROLES;

/**
 * `distributors/{d}/customers/{id}`. The id is the phone itself, normalized (nine digits that
 * start with 9): the rules tie a driver's point to the phone of the order it carries with one
 * comparison, and the office finds a caller with one read.
 * A card a driver created at a door has only the phone and the point: no name, address or
 * reference until the office completes it, and `updatedBy`/`updatedAt` null (the office's edits).
 */
export interface CustomerCard {
  id: string;
  phone: string;
  name: string | null;
  addressLine: string | null;
  reference: string | null;
  point: GeoPoint | null;
  /** Who put the point there and when: null while there is no point. */
  pointBy: string | null;
  pointAt: Date | null;
  /** The office member who last saved the card and when: null on a card a driver created. */
  updatedBy: string | null;
  updatedAt: Date | null;
}

/** What the office saves; texts already trimmed, empty optional texts as null. */
export interface CustomerCardInput {
  phone: string;
  name: string;
  addressLine: string | null;
  reference: string | null;
  point: GeoPoint | null;
}

/** The raw form of the office. */
export interface CustomerCardForm {
  phone: string;
  name: string;
  addressLine: string;
  reference: string;
  point: GeoPoint | null;
}

/** The id of the card of a phone as people type it (`+51 987 654 321`), or null if it is not one. */
export function customerIdOf(rawPhone: string): string | null {
  const phone = normalizePeruvianMobile(rawPhone.trim());
  return isValidPeruvianMobile(phone) ? phone : null;
}

export function isCustomerId(id: string): boolean {
  return isValidPeruvianMobile(id);
}

const optional = (text: string): string | null => (text === '' ? null : text);

/** The card the office can save, or every field that is not ready. */
export function prepareCustomerCard(form: CustomerCardForm): Validated<CustomerCardInput> {
  const phone = normalizePeruvianMobile(form.phone.trim());
  const name = form.name.trim();
  const addressLine = form.addressLine.trim();
  const reference = form.reference.trim();
  const checks: [string, FieldIssue['code'] | null][] = [
    ['phone', checkPhone(phone)],
    ['name', checkVisibleText(name, 1, CUSTOMER_NAME_MAX_LENGTH)],
    ['addressLine', checkVisibleText(addressLine, 0, CUSTOMER_ADDRESS_MAX_LENGTH)],
    ['reference', checkVisibleText(reference, 0, CUSTOMER_REFERENCE_MAX_LENGTH)],
    ['point', form.point === null || isValidGeoPoint(form.point) ? null : 'invalid'],
  ];
  const issues = checks.flatMap(([field, code]) => (code ? [{ field, code }] : []));
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    value: {
      phone,
      name,
      addressLine: optional(addressLine),
      reference: optional(reference),
      point: form.point,
    },
  };
}

/** The form of the office opened on a stored card (empty texts where the card has none). */
export function formOfCard(card: CustomerCard): CustomerCardForm {
  return {
    phone: card.phone,
    name: card.name ?? '',
    addressLine: card.addressLine ?? '',
    reference: card.reference ?? '',
    point: card.point,
  };
}

const samePoint = (a: GeoPoint | null, b: GeoPoint | null): boolean =>
  a === null || b === null ? a === b : a.lat === b.lat && a.lng === b.lng;

/**
 * What saving a card does to its point: `keep` leaves the point and who put it there untouched
 * (the rules demand it when the point does not move), `stamp` writes the new point signed by
 * whoever saves, `clear` removes it with its signature.
 */
export type PointChange = 'keep' | 'stamp' | 'clear';

export function pointChangeOf(stored: CustomerCard | null, point: GeoPoint | null): PointChange {
  if (samePoint(stored?.point ?? null, point)) return 'keep';
  return point === null ? 'clear' : 'stamp';
}

export function canKeepCustomerBook(role: MemberRole): boolean {
  return (BOOK_KEEPER_ROLES as readonly MemberRole[]).includes(role);
}

/** The order a driver carries now, with the phone of its contact. */
export interface CarriedOrder {
  order: Pick<Order, 'driverUid' | 'status'>;
  contactPhone: string;
}

/**
 * Whether `viewer` may read the card of `phone` (the rules repeat it): the office always, a
 * driver only while the order it carries (`WITH_DRIVER`) is for that phone; nobody else.
 */
export function readsCustomerCard(
  viewer: { uid: string; role: MemberRole },
  phone: string,
  carried: CarriedOrder | null,
): boolean {
  if (canKeepCustomerBook(viewer.role)) return true;
  return (
    carried !== null &&
    carried.order.driverUid === viewer.uid &&
    isWithDriver(carried.order.status) &&
    carried.contactPhone === phone
  );
}

export type DoorPointRefusal =
  'notAllowed' | 'readOnly' | 'notYourOrder' | 'notArrived' | 'otherPhone' | 'invalidPoint';

export interface DoorPointAttempt {
  driverUid: string;
  role: MemberRole;
  writable: boolean;
  /** The order its shift names now (`currentOrderId`), or null when it carries none. */
  carried: CarriedOrder | null;
  phone: string;
  point: GeoPoint;
}

/**
 * Why the driver cannot save `point` as the door of `phone`, or null. Only at the door: the
 * order it carries is its own, in `arrived`, and for that phone.
 */
export function doorPointRefusal(attempt: DoorPointAttempt): DoorPointRefusal | null {
  const { carried } = attempt;
  if (attempt.role !== 'driver') return 'notAllowed';
  if (!attempt.writable) return 'readOnly';
  if (carried === null || carried.order.driverUid !== attempt.driverUid) return 'notYourOrder';
  if (carried.order.status !== 'arrived') return 'notArrived';
  if (carried.contactPhone !== attempt.phone) return 'otherPhone';
  return isValidGeoPoint(attempt.point) ? null : 'invalidPoint';
}

export class DoorPointError extends DomainError {
  constructor(readonly reason: DoorPointRefusal) {
    super(`The point at the door cannot be saved: ${reason}`);
  }
}

/** The card a phone order leaves in the book when the office ticks "guardar en libreta". */
export function cardOfContact(contact: ContactDetails): CustomerCardInput {
  return {
    phone: contact.customerPhone,
    name: contact.customerName,
    addressLine: contact.address.line,
    reference: contact.address.reference,
    point: contact.address.point,
  };
}
