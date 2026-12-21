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
}

/**
 * Creates or edits the card of `card.phone`, signed by the author. A point that does not move
 * keeps who put it there (a driver at the door, say); a new one is signed by the author. Only
 * while the distributor is writable. Throws `PermissionDeniedError` (not the office, read-only,
 * a field the rules refuse) or `OfflineError`. Cost: 1 read + 1 write, plus 1 lookup by the
 * rules for the read and 2 for the write.
 */
export function saveCustomerCard(save: CardSave): Promise<void> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const stored = await readCardIn(tx, save.distributorId, save.card.phone);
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
 * The driver at the door saves its point on the card of that phone, or creates a card with the
 * phone and the point alone when there is none. Nothing else of the card changes. Throws
 * `PermissionDeniedError` (the order it carries is not in `arrived`, is not for that phone, the
 * distributor is read-only) or `OfflineError`. Cost: 1 read + 1 write, plus 5 lookups by the
 * rules for the read and 6 for the write.
 */
export function saveDoorPoint(save: DoorPointSave): Promise<void> {
  const { distributorId: d, driverUid, phone } = save;
  const point = { lat: save.point.lat, lng: save.point.lng };
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const ref = doc(db, paths.customer(d, phone));
      const signed = { point, pointBy: driverUid, pointAt: serverTimestamp() };
      if ((await tx.get(cardRef(d, phone))).exists()) {
        tx.update(ref, signed);
        return;
      }
      tx.set(ref, {
        phone,
        name: null,
        addressLine: null,
        reference: null,
        ...signed,
        updatedBy: null,
        updatedAt: null,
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
 * Writes the card as the rules expect it from the office: a whole new card, or an edit that
 * leaves the point and its signature alone unless the point moved (`pointChangeOf`).
 */
export function writeCardIn(
  tx: Transaction,
  save: CardSave & { stored: CustomerCard | null },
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
    tx.set(ref, { phone: card.phone, ...texts, ...signedPoint });
    return;
  }
  const moved = pointChangeOf(stored, card.point) !== 'keep';
  tx.update(ref, moved ? { ...texts, ...signedPoint } : texts);
}
