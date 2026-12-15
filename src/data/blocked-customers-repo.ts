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
} from 'firebase/firestore';
import { BLOCKED_CUSTOMERS_QUERY_LIMIT, type BlockedCustomer } from '../domain/customers/blocking';
import { blockedCustomerConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { paths } from './paths';

// Accounts a distributor no longer serves from the app (PLAN 4.4, user's decision of
// 2026-12-05). Owner and dispatcher only, for every function here: the account itself never
// reads whether it is blocked; its app order is simply refused (`PermissionDeniedError`).

const blockRef = (d: string, customerUid: string) =>
  doc(db, paths.blockedCustomer(d, customerUid)).withConverter(blockedCustomerConverter);

export interface BlockRequest {
  distributorId: string;
  /** The account of the app order it is decided from (`order.customerUid`). */
  customerUid: string;
  /** That order: the rules check it is one of that account at that distributor. */
  orderId: string;
  /** The owner or the dispatcher blocking. */
  blockedBy: string;
  /** From `normalizeBlockReason`; null for none. For the staff only. */
  reason: string | null;
}

/**
 * Stops the account from ordering at this distributor from the app; also while read-only.
 * Blocking an account that is already blocked changes nothing (the first reason stays).
 * Throws `PermissionDeniedError` (not the office, the order is not of that account, an invalid
 * reason) or `OfflineError`. Cost: 1 read + 1 write, plus 1 lookup by the rules for the read
 * and 2 for the write.
 */
export function blockCustomer(request: BlockRequest): Promise<void> {
  const { distributorId: d, customerUid } = request;
  return guarded(() =>
    runTransaction(db, async (tx) => {
      if ((await tx.get(blockRef(d, customerUid))).exists()) return;
      tx.set(doc(db, paths.blockedCustomer(d, customerUid)), {
        orderId: request.orderId,
        blockedBy: request.blockedBy,
        blockedAt: serverTimestamp(),
        reason: request.reason,
      });
    }),
  );
}

/**
 * Lets the account order from the app again. Only while the distributor is writable. Lifting a
 * block that is not there changes nothing. Throws `PermissionDeniedError` or `OfflineError`.
 * Cost: 1 write (a delete), plus 2 lookups by the rules.
 */
export function unblockCustomer(d: string, customerUid: string): Promise<void> {
  return guarded(() => deleteDoc(doc(db, paths.blockedCustomer(d, customerUid))));
}

/**
 * The blocked accounts, latest first, up to `pageSize` (the rules cap 50). The name of each is
 * in the contact of its `orderId` (`listOrderContacts`). Cost: one read per block (one when
 * there is none), plus 1 by the rules.
 */
export function listBlockedCustomers(
  d: string,
  pageSize = BLOCKED_CUSTOMERS_QUERY_LIMIT,
): Promise<BlockedCustomer[]> {
  return guarded(async () => {
    const latest = query(
      collection(db, paths.blockedCustomers(d)).withConverter(blockedCustomerConverter),
      orderBy('blockedAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(latest)).docs.map((block) => block.data());
  });
}

/** The block of one account, or null: for the office, next to an order. Cost: 1 read, +1. */
export function getCustomerBlock(d: string, customerUid: string): Promise<BlockedCustomer | null> {
  return guarded(async () => {
    const found = await getDoc(blockRef(d, customerUid));
    return found.exists() ? found.data() : null;
  });
}

/** Whether the office blocked that account. Same cost as `getCustomerBlock`. */
export async function isCustomerBlocked(d: string, customerUid: string): Promise<boolean> {
  return (await getCustomerBlock(d, customerUid)) !== null;
}
