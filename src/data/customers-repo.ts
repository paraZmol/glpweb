import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type Transaction,
} from 'firebase/firestore';
import {
  CUSTOMERS_QUERY_LIMIT,
  type CustomerCard,
  type CustomerCardInput,
  customerIdOf,
  pointChangeOf,
} from '../domain/customers/customer-book';
import { doorPointReadyAt, DoorPointError } from '../domain/customers/door-point';
import { CardGoneError } from '../domain/customers/errors';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import type { GeoPoint } from '../domain/geo/distance';
import { customerCardConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { paths } from './paths';

// The distributor's book of customers (PLAN 4.9, user 2026-12-21). The owner and the dispatcher
// read and keep it; a driver reads only the card of the phone of the order it carries and saves
// the point at that door. The rules check every one of these again: a refusal is a
// `PermissionDeniedError`.

const cardRef = (d: string, phone: string) =>
  doc(db, paths.customer(d, phone)).withConverter(customerCardConverter);

/**
 * The card of a phone as people type it, or null when there is none or the text is not a mobile
 * (then nothing is read). The office, or a driver for the phone of the order it carries. Cost:
 * 1 read, plus 1 by the rules for the office and 5 for a driver.
 */
export function getCustomerCard(d: string, rawPhone: string): Promise<CustomerCard | null> {
  const phone = customerIdOf(rawPhone);
  if (phone === null) return Promise.resolve(null);
  return guarded(async () => {
    const found = await getDoc(cardRef(d, phone));
    return found.exists() ? found.data() : null;
  });
}

/**
 * A page of the book for the office, the latest saved first; the cards a driver created at a
 * door and nobody completed yet come last. Cost: one read per card (one when there is none),
 * plus 1 by the rules.
 */
export function listCustomerCards(
  d: string,
  pageSize = CUSTOMERS_QUERY_LIMIT,
): Promise<CustomerCard[]> {
  return guarded(async () => {
    const latest = query(
      collection(db, paths.customers(d)).withConverter(customerCardConverter),
      orderBy('updatedAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(latest)).docs.map((card) => card.data());
  });
}

export interface CardSave {
  distributorId: string;
  /** The owner or the dispatcher saving it. */
  authorUid: string;
  /** From `prepareCustomerCard` (or `cardOfContact`). */
  card: CustomerCardInput;
  /**
   * The person did not touch the pin in the editor: the point is left out of the write, so a
   * point a driver saved at the door meanwhile stays (flow-tester, 2026-12-22).
   */
  keepsPoint?: boolean;
  /**
   * The card was opened from the book to edit: it must still be there. Without it the save
   * would create it again, with a consent nobody confirmed (role-walker, 2026-12-23).
   */
  isEdit?: boolean;
}

/**
 * Creates or edits the card of `card.phone`, signed by the author. Creating it records that the
 * author confirmed the person's yes to the book (`consentBy`, `consentAt`): the screen asks
 * first. An edit does not move `lastOrderAt` (only a phone order does). A point that does not move
 * keeps who put it there (a driver at the door, say); a new one is signed by the author. Only
 * while the distributor is writable. Throws `CardGoneError` (an edit of a card deleted meanwhile,
 * before writing), `PermissionDeniedError` (not the office, read-only, a field the rules refuse)
 * or `OfflineError`. Cost: 1 read + 1 write, plus 1 lookup by the rules for the read and 2 for
 * the write.
 */
export function saveCustomerCard(save: CardSave): Promise<void> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const stored = await readCardIn(tx, save.distributorId, save.card.phone);
      if (save.isEdit && stored === null) throw new CardGoneError(save.card.phone);
      writeCardIn(tx, { ...save, stored });
    }),
  );
}

/** Deletes a card: the office, while writable. Cost: 1 write (a delete), plus 2 lookups. */
export function deleteCustomerCard(d: string, phone: string): Promise<void> {
  return guarded(() => deleteDoc(doc(db, paths.customer(d, phone))));
}

export interface DoorPointSave {
  distributorId: string;
  driverUid: string;
  /** The phone of the contact of the order the driver carries, in `arrived`. */
  phone: string;
  /** One reading of the GPS at the door. */
  point: GeoPoint;
}

/**
 * The driver at the door moves the point of the card of that phone; nothing else of the card
 * changes. Only a card that exists (the person said yes to the book): without one it throws
 * `DoorPointError('noCard')`, and `DoorPointError('tooSoon')` within 30 s of the previous point,
 * before writing. Then `PermissionDeniedError` (not a phone order of its own in `arrived` for
 * that phone, read-only) or `OfflineError`. Cost: 1 read + 1 write, plus 5 lookups by the rules
 * for the read and 6 for the write.
 */
export async function saveDoorPoint(save: DoorPointSave): Promise<void> {
  try {
    await writeDoorPoint(save);
  } catch (error) {
    throw await doorRefusalOf(error, save);
  }
}

/**
 * Two drivers at the same door: the rules refuse the one whose write lands second, as if it had
 * no permission. The card read again tells what happened: just saved, or no longer in the book.
 */
async function doorRefusalOf(error: unknown, save: DoorPointSave): Promise<unknown> {
  if (!(error instanceof PermissionDeniedError)) return error;
  const stored = await getCustomerCard(save.distributorId, save.phone).catch(() => undefined);
  if (stored === undefined) return error;
  if (stored === null) return new DoorPointError('noCard');
  const readyAt = doorPointReadyAt(stored.pointAt);
  if (readyAt && new Date() <= readyAt) return new DoorPointError('tooSoon', stored.pointAt);
  return error;
}

function writeDoorPoint(save: DoorPointSave): Promise<void> {
  const { distributorId: d, driverUid, phone } = save;
  const point = { lat: save.point.lat, lng: save.point.lng };
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const stored = await readCardIn(tx, d, phone);
      if (stored === null) throw new DoorPointError('noCard');
      const readyAt = doorPointReadyAt(stored.pointAt);
      if (readyAt && new Date() <= readyAt) throw new DoorPointError('tooSoon', stored.pointAt);
      tx.update(doc(db, paths.customer(d, phone)), {
        point,
        pointBy: driverUid,
        pointAt: serverTimestamp(),
      });
    }),
  );
}

// ------------------------------------------------------- inside another transaction ----

/** The stored card of `phone` read in `tx`, so the write that follows knows its point. */
export async function readCardIn(
  tx: Transaction,
  d: string,
  phone: string,
): Promise<CustomerCard | null> {
  const found = await tx.get(cardRef(d, phone));
  return found.exists() ? found.data() : null;
}

/**
 * Writes the card as the rules expect it from the office: a whole new card with the consent
 * and its last order now, or an edit that leaves the point and its signature alone unless the
 * point moved (`pointChangeOf`) and never touches the consent.
 */
export function writeCardIn(
  tx: Transaction,
  save: CardSave & {
    stored: CustomerCard | null;
    /** A phone order saves it: its last order is now (12 months of keeping start again). */
    withOrder?: boolean;
  },
): void {
  const { card, authorUid, stored } = save;
  const ref = doc(db, paths.customer(save.distributorId, card.phone));
  const point = card.point && { lat: card.point.lat, lng: card.point.lng };
  const signedPoint = {
    point,
    pointBy: point ? authorUid : null,
    pointAt: point ? serverTimestamp() : null,
  };
  const texts = {
    name: card.name,
    addressLine: card.addressLine,
    reference: card.reference,
    updatedBy: authorUid,
    updatedAt: serverTimestamp(),
  };
  if (stored === null) {
    // Creating it records the person's yes, confirmed by the author, and starts the 12 months.
    const now = serverTimestamp();
    const consent = { consentBy: authorUid, consentAt: now, lastOrderAt: now };
    tx.set(ref, { phone: card.phone, ...texts, ...signedPoint, ...consent });
    return;
  }
  const moved = !save.keepsPoint && pointChangeOf(stored, card.point) !== 'keep';
  const ordered = save.withOrder ? { lastOrderAt: serverTimestamp() } : {};
  tx.update(ref, { ...texts, ...(moved ? signedPoint : {}), ...ordered });
}
