// The distributor's book of customers (PLAN 4.9, user 2026-12-21): who phones, where they live
// and the point a driver saved at their door, so the next call fills itself in. One card per
// phone number; firebase/firestore.rules (`customers`) holds the same conditions.
import { type GeoPoint, isValidGeoPoint } from '../geo/distance';
import type { ContactDetails } from '../orders/contact';
import { isValidPeruvianMobile, normalizePeruvianMobile } from '../tenancy/contact';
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
 * Only the office creates a card, once the person said yes to the book; a driver only moves the
 * point of one that exists. Fields added after the first cards read as null (rule 10).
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
  /** The office member who last saved the card and when. */
  updatedBy: string | null;
  updatedAt: Date | null;
  /** Who confirmed the person's yes to the book and when: set on creation, never changed. */
  consentBy: string | null;
  consentAt: Date | null;
  /** When it was created or a phone order last saved it: 12 months later it expires. */
  lastOrderAt: Date | null;
}

/** Months a card is kept without orders (legal-compliance 2026-12-21, privacy §6). */
export const CARD_RETENTION_MONTHS = 12;

/**
 * Since when the card has no orders, if that is `CARD_RETENTION_MONTHS` calendar months or more,
 * counted from `lastOrderAt` (or `updatedAt` on a card without it); else null. No server deletes
 * it: the book marks it and the office deletes it. A card with neither date is not judged.
 */
export function expiredSinceOf(
  card: Pick<CustomerCard, 'lastOrderAt' | 'updatedAt'>,
  now: Date,
): Date | null {
  const since = card.lastOrderAt ?? card.updatedAt;
  if (since === null) return null;
  const expiresAt = new Date(since);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + CARD_RETENTION_MONTHS);
  return now >= expiresAt ? since : null;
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

/**
 * The card a phone order leaves in the book when the office ticks "Guardar en la libreta". The
 * texts are the order's. The point: a stored card that has one keeps it (and its signature,
 * `pointChangeOf` answers `keep`) unless the office moved the pin on purpose (`pinMoved`); a
 * card with no point, or none at all, takes the pin of the order. A pin the form filled in from
 * the card, or one placed without looking at the card, never overwrites a point a driver saved
 * at the door.
 */
export function bookCardOfPhoneOrder(
  contact: ContactDetails,
  stored: CustomerCard | null,
  pinMoved: boolean,
): CustomerCardInput {
  const keepsStored = stored?.point != null && !pinMoved;
  return {
    phone: contact.customerPhone,
    name: contact.customerName,
    addressLine: contact.address.line,
    reference: contact.address.reference,
    point: keepsStored && stored ? stored.point : contact.address.point,
  };
}

/**
 * Whether the office moved the pin on purpose, for `bookCardOfPhoneOrder`: the card had no point
 * to fill in, or the pin is not the one the card filled in.
 */
export function isPinMovedFrom(cardPoint: GeoPoint | null, pin: GeoPoint): boolean {
  return cardPoint === null || cardPoint.lat !== pin.lat || cardPoint.lng !== pin.lng;
}

// The driver's side lives in door-point.ts; re-exported for the callers written before the split.
export {
  type CarriedOrder,
  DOOR_POINT_WAIT_SECONDS,
  doorPointReadyAt,
  doorPointRefusal,
  type DoorPointAttempt,
  DoorPointError,
  type DoorPointRefusal,
  readsCustomerCard,
} from './door-point';
