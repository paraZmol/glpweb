import { doc, getDoc, runTransaction, serverTimestamp, type Transaction } from 'firebase/firestore';
import { guarded } from './errors';
import { db } from './firebase';
import { type Unsubscribe, watchDocuments } from './live';
import { paths } from './paths';
import { locationsKeyConverter } from './tracking-converters';
import { newTrackingKey } from './tracking-key';

// The keys of Realtime Database live in Firestore (PLAN 6.1, §11 2026-12-16): its rules decide
// who reads them, and reading one is what lets someone reach the positions behind it.

const keyRef = (d: string) => doc(db, paths.trackingKey(d)).withConverter(locationsKeyConverter);

/**
 * The key of the positions of `d`, or null while nobody created it. Its active staff only:
 * anyone else gets `PermissionDeniedError`. Cost: 1 read, plus 1 by the rules.
 */
export function getLocationsKey(d: string): Promise<string | null> {
  return guarded(async () => (await getDoc(keyRef(d))).data()?.key ?? null);
}

/**
 * The key of the positions of `d`, created when missing (any active member may: the first map
 * or the first shift that needs it). Throws `PermissionDeniedError` or `OfflineError`.
 * Cost: 1 read (+1 write when it creates it), and 1 lookup by the rules for each.
 */
export function ensureLocationsKey(d: string, uid: string): Promise<string> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const current = (await tx.get(keyRef(d))).data();
      if (current) return current.key;
      return writeNewKey(tx, d, uid);
    }),
  );
}

/** The current key of `d` inside a transaction, before any write; null while there is none. */
export async function readLocationsKey(tx: Transaction, d: string): Promise<string | null> {
  return (await tx.get(keyRef(d))).data()?.key ?? null;
}

/** Writes a fresh key in a transaction that already read the current one. Returns it. */
export function writeNewKey(tx: Transaction, d: string, uid: string): string {
  const key = newTrackingKey();
  tx.set(doc(db, paths.trackingKey(d)), { key, rotatedAt: serverTimestamp(), rotatedBy: uid });
  return key;
}

export interface RenewedKey {
  /** The key nobody should use any more; null when there was none. */
  previous: string | null;
  key: string;
}

/**
 * Owner only, also while read-only: replaces the key of the positions, so whoever held the old
 * one reaches nothing new (switching someone off does it on its own, in `changeStaffMember`).
 * Clean the old key afterwards (`readLocations`, `leftUnderOldKey`, `removeLocations`).
 * Throws `PermissionDeniedError` or `OfflineError`. Cost: 1 read + 1 write, 1 lookup each.
 */
export function renewLocationsKey(d: string, uid: string): Promise<RenewedKey> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const previous = (await tx.get(keyRef(d))).data()?.key ?? null;
      return { previous, key: writeNewKey(tx, d, uid) };
    }),
  );
}

/**
 * Follows the key of `d` while a map is open or a shift publishes: when the owner renews it,
 * the new one arrives here and the publisher moves to it. `onChange(null)` while there is none.
 * Losing the access (switched off) is reported to `onError` as `PermissionDeniedError` on the
 * next change. Cost: 1 read when it starts and 1 per renewal, plus 1 lookup by the rules.
 */
export function watchLocationsKey(
  d: string,
  onChange: (key: string | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchDocuments(
    [keyRef(d)] as const,
    ([snapshot]) => onChange(snapshot.data()?.key ?? null),
    onError,
    { serverOnly: true },
  );
}
