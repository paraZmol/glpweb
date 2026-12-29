import type { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  doc,
  type DocumentSnapshot,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  type Query,
  type QueryDocumentSnapshot,
  startAfter,
  Timestamp,
  where,
} from 'firebase/firestore';
import { EXPORT_PAGE_SIZE } from '../domain/account/constants';
import type {
  ExportedOrder,
  FoundedDistributor,
  JsonRecord,
  StoredRecord,
} from '../domain/account/data-export';
import { MAX_ACCEPTANCE_ENTRIES } from '../domain/legal/versions';
import { ORDER_HISTORY_LIMIT } from '../domain/orders/constants';
import type { OrderStatus } from '../domain/orders/status';
import { MAX_ADDRESSES_PER_USER, MEMBERSHIPS_QUERY_LIMIT } from '../domain/tenancy/constants';
import { firebaseCodeOf, guarded } from './errors';
import { auth, db } from './firebase';
import { toPlainRecord } from './plain-json';
import { collectionGroups, paths } from './paths';

// "Download my data" (PLAN 10.2b-a): reads only what is the signed-in account's own, as plain
// JSON with its path, straight from the server (never an answer from this device's cache). Every
// query filters by the account and carries a limit; longer lists go page by page up to `max`.
// The rules decide what this can reach; the domain decides what goes in the file.

/** Orders whose contact, log and rating are read at the same time. */
const ORDERS_AT_ONCE = 10;
const DELIVERED = 'delivered' satisfies OrderStatus;

const recordOf = (snapshot: DocumentSnapshot): StoredRecord => ({
  path: snapshot.ref.path,
  data: toPlainRecord(snapshot.data() ?? {}),
});

const dataOf = (snapshot: DocumentSnapshot): JsonRecord | null =>
  snapshot.exists() ? toPlainRecord(snapshot.data()) : null;

const readDoc = (path: string) => getDocFromServer(doc(db, path));

/** The distributor a document under `distributors/{d}/…` belongs to. */
export const distributorIdOfPath = (path: string): string => path.split('/')[1] ?? '';

/** The id of the document at `path`. */
const idOfPath = (path: string): string => path.split('/').at(-1) ?? '';

/** Up to `max` documents of `base`, page by page in its order. */
async function readPages(base: Query, max: number): Promise<QueryDocumentSnapshot[]> {
  const found: QueryDocumentSnapshot[] = [];
  let last: QueryDocumentSnapshot | undefined;
  while (found.length < max) {
    const size = Math.min(EXPORT_PAGE_SIZE, max - found.length);
    const after = last ? [startAfter(last)] : [];
    const page = await getDocsFromServer(query(base, ...after, limit(size)));
    found.push(...page.docs);
    if (page.size < size) break;
    last = page.docs.at(-1);
  }
  return found;
}

/** `operation` for each item, `atOnce` at a time, in order. */
async function inRounds<T, R>(
  items: readonly T[],
  atOnce: number,
  operation: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += atOnce) {
    results.push(...(await Promise.all(items.slice(start, start + atOnce).map(operation))));
  }
  return results;
}

const isoOf = (text: string | undefined): string | null =>
  text && !Number.isNaN(Date.parse(text)) ? new Date(text).toISOString() : null;

/** The sign-in account as Firebase Auth keeps it (never a password: it has none). */
export function readSignInAccount(): JsonRecord | null {
  const user: User | null = auth.currentUser;
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    phoneNumber: user.phoneNumber,
    photoUrl: user.photoURL,
    providers: user.providerData.map((provider) => provider.providerId),
    createdAt: isoOf(user.metadata.creationTime),
    lastSignInAt: isoOf(user.metadata.lastSignInTime),
  };
}

export interface AccountBasics {
  profile: JsonRecord | null;
  addresses: StoredRecord[];
  legalAcceptances: StoredRecord[];
  memberships: StoredRecord[];
  isPlatformAdmin: boolean;
}

/**
 * Profile, addresses, history of acceptances, memberships and the platform grant. Cost: 2 reads
 * plus 1 per address, acceptance and membership (at least 1 per empty list); 0 by the rules.
 */
export function readAccountBasics(uid: string): Promise<AccountBasics> {
  return guarded(async () => {
    const acceptances = query(collection(db, paths.userAcceptances(uid)), orderBy('acceptedAt'));
    const members = collectionGroup(db, collectionGroups.members);
    const [profile, addresses, accepted, memberships, grant] = await Promise.all([
      readDoc(paths.user(uid)),
      readPages(collection(db, paths.userAddresses(uid)), MAX_ADDRESSES_PER_USER),
      readPages(acceptances, MAX_ACCEPTANCE_ENTRIES),
      getDocsFromServer(query(members, where('uid', '==', uid), limit(MEMBERSHIPS_QUERY_LIMIT))),
      readDoc(paths.platformAdmin(uid)),
    ]);
    return {
      profile: dataOf(profile),
      addresses: addresses.map(recordOf),
      legalAcceptances: accepted.map(recordOf),
      memberships: memberships.docs.map(recordOf),
      isPlatformAdmin: grant.exists(),
    };
  });
}

/**
 * A distributor the account founded: its control first, and only when it names the account
 * owner, the public profile, the private settings and the platform's note. Cost: 1 read, or 4
 * (+1 by the rules for the note, +1 for a profile that does not take orders).
 */
export function readFoundedDistributor(d: string, uid: string): Promise<FoundedDistributor | null> {
  return guarded(async () => {
    const control = dataOf(await readDoc(paths.distributorControl(d)));
    if (control?.ownerUid !== uid) return null;
    const [profile, settings, review] = await Promise.all([
      readDoc(paths.distributor(d)),
      readDoc(paths.distributorPrivateSettings(d)),
      readDoc(paths.distributorReview(d)),
    ]);
    return {
      distributorId: d,
      publicProfile: dataOf(profile),
      control,
      privateSettings: dataOf(settings),
      reviewNote: dataOf(review),
    };
  });
}

/**
 * The account's orders as a customer in every distributor, newest first, up to `max`
 * (collection group `orders (customerUid, createdAt desc)`). Cost: 1 read per order (at least
 * 1); 0 by the rules.
 */
export function readMyOrders(uid: string, max: number): Promise<StoredRecord[]> {
  return guarded(async () => {
    const orders = query(
      collectionGroup(db, collectionGroups.orders),
      where('customerUid', '==', uid),
      orderBy('createdAt', 'desc'),
    );
    return (await readPages(orders, max)).map(recordOf);
  });
}

/**
 * The account's contacts of these orders of one distributor, by order id: its contacts there
 * from the oldest of those orders on, newest first (index `orderContacts (customerUid,
 * createdAt desc)`). A contact shares the `createdAt` of its order. Not by
 * `documentId() in`: the rules check such a query id by id, so one missing contact refuses
 * it all, and past 20 ids they cannot evaluate it (role-walker 2026-12-29;
 * firebase/tests/my-orders-group.rules.test.ts). A contact that is gone is simply not found.
 */
async function contactsIn(d: string, uid: string, orders: readonly StoredRecord[]) {
  const times = orders.map((order) => Date.parse(String(order.data.createdAt)));
  const oldest = Math.min(...times);
  const since = Number.isFinite(oldest)
    ? [where('createdAt', '>=', Timestamp.fromMillis(oldest))]
    : [];
  const mine = query(
    collection(db, paths.orderContacts(d)),
    where('customerUid', '==', uid),
    ...since,
    orderBy('createdAt', 'desc'),
  );
  const found = await readPages(mine, orders.length + EXPORT_PAGE_SIZE);
  return new Map(found.map((contact) => [contact.id, recordOf(contact)]));
}

/**
 * The rating the account gave to a delivered order. One the rules refuse is left out: the
 * account delivered that order itself, and whoever delivers never reads its rating.
 */
async function ratingOf(d: string, orderId: string): Promise<StoredRecord | null> {
  try {
    const rating = await readDoc(paths.rating(d, orderId));
    return rating.exists() ? recordOf(rating) : null;
  } catch (error) {
    if (firebaseCodeOf(error) === 'permission-denied') return null;
    throw error;
  }
}

async function detailsOf(order: StoredRecord, contact: StoredRecord | null) {
  const d = distributorIdOfPath(order.path);
  const orderId = idOfPath(order.path);
  const log = query(collection(db, paths.orderHistory(d, orderId)), orderBy('at', 'asc'));
  const [history, rating] = await Promise.all([
    readPages(log, ORDER_HISTORY_LIMIT),
    order.data.status === DELIVERED ? ratingOf(d, orderId) : Promise.resolve(null),
  ]);
  return { order, contact, history: history.map(recordOf), rating };
}

/**
 * Contact, log and rating of each order. Cost: 1 read per contact (at least 1 per distributor); per order 1 per log entry (+1 by the rules); per delivered order 1 for its
 * rating (+1 by the rules when it was not rated).
 */
export function readOrderDetails(
  uid: string,
  orders: readonly StoredRecord[],
): Promise<ExportedOrder[]> {
  return guarded(async () => {
    /** By the path of its order. */
    const contacts = new Map<string, StoredRecord>();
    for (const d of new Set(orders.map((order) => distributorIdOfPath(order.path)))) {
      const there = orders.filter((order) => distributorIdOfPath(order.path) === d);
      const found = await contactsIn(d, uid, there);
      for (const order of there) {
        const contact = found.get(idOfPath(order.path));
        if (contact) contacts.set(order.path, contact);
      }
    }
    return inRounds(orders, ORDERS_AT_ONCE, (order) =>
      detailsOf(order, contacts.get(order.path) ?? null),
    );
  });
}

/** Pointers named by the account's uid, one per distributor (`liveOrders`, `driverShifts`). */
export function readOwnPointers(
  pathOf: (d: string) => string,
  distributorIds: readonly string[],
): Promise<StoredRecord[]> {
  return guarded(async () => {
    const pointers = await Promise.all([...new Set(distributorIds)].map((d) => readDoc(pathOf(d))));
    return pointers.filter((pointer) => pointer.exists()).map(recordOf);
  });
}

/** The account's `liveOrders` pointers. Cost: 1 read per distributor; 0 by the rules. */
export const readLiveOrders = (uid: string, distributorIds: readonly string[]) =>
  readOwnPointers((d) => paths.liveOrder(d, uid), distributorIds);

/** The account's `driverShifts` pointers. Cost: 1 read per distributor; 0 by the rules. */
export const readDriverShiftPointers = (uid: string, distributorIds: readonly string[]) =>
  readOwnPointers((d) => paths.driverShift(d, uid), distributorIds);

export interface DriverRecords {
  shifts: StoredRecord[];
  settlements: StoredRecord[];
}

/**
 * The shifts the account opened as a driver in `d` and their settlements, newest first, up to
 * `max` each. For an active owner or driver there (the rules refuse anyone else). Cost: 1 read
 * per document (at least 1 per list) + 1 by the rules per page.
 */
export function readDriverRecords(d: string, uid: string, max: number): Promise<DriverRecords> {
  return guarded(async () => {
    const mine = where('driverUid', '==', uid);
    const shifts = query(collection(db, paths.shifts(d)), mine, orderBy('createdAt', 'desc'));
    const settled = query(
      collection(db, paths.shiftSettlements(d)),
      mine,
      orderBy('settledAt', 'desc'),
    );
    const [opened, settlements] = await Promise.all([
      readPages(shifts, max),
      readPages(settled, max),
    ]);
    return { shifts: opened.map(recordOf), settlements: settlements.map(recordOf) };
  });
}

/**
 * The adjustments of the plant stock the account made in `d`, newest first, up to `max` (index
 * `stockMovements (authorUid, createdAt desc)`). For an active owner or dispatcher there. Cost:
 * 1 read per adjustment (at least 1) + 1 by the rules per page.
 */
export function readStockAdjustments(d: string, uid: string, max: number): Promise<StoredRecord[]> {
  return guarded(async () => {
    const movements = query(
      collection(db, paths.stockMovements(d)),
      where('authorUid', '==', uid),
      orderBy('createdAt', 'desc'),
    );
    return (await readPages(movements, max)).map(recordOf);
  });
}
