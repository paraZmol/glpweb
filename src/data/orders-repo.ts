import {
  collection,
  doc,
  documentId,
  type DocumentReference,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import type { Product } from '../domain/catalog/product';
import { ORDER_HISTORY_LIMIT, ORDERS_QUERY_LIMIT } from '../domain/orders/constants';
import {
  creationRefusal,
  isOutsideCoverage,
  originFor,
  promisedMinutesFor,
} from '../domain/orders/creation';
import { isDeliveryTooSoon } from '../domain/orders/delivery-wait';
import {
  OrderChangedError,
  OrderNotCreatedError,
  OrderRushError,
  OrderTransitionError,
} from '../domain/orders/errors';
import { deliveryOverload, soldLoadAfter } from '../domain/shifts/sold-load';
import { applyTransition, creationEntry, type OrderLogEntry } from '../domain/orders/history';
import type { LineRequest } from '../domain/orders/lines';
import { type ContactDetails, type OrderContact, zoneOf } from '../domain/orders/contact';
import type { Order } from '../domain/orders/order';
import type { Payment } from '../domain/orders/payment';
import type { CancellationRequest } from '../domain/orders/reasons';
import { ALIVE, isAlive, type OrderStatus, WITH_DRIVER } from '../domain/orders/status';
import { orderTotals } from '../domain/orders/totals';
import type { Promotion } from '../domain/pricing/promotion';
import type { OrderActor, OrderActorRole } from '../domain/orders/transitions';
import { isWritable } from '../domain/tenancy/status';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import type { PublicDistributor } from '../domain/tenancy/types';
import {
  controlConverter,
  memberConverter,
  orderContactConverter,
  orderConverter,
  orderLogEntryConverter,
  productConverter,
  publicDistributorConverter,
} from './converters';
import { firebaseCodeOf, guarded, toDataError } from './errors';
import { db } from './firebase';
import { type Unsubscribe, watchDocuments, watchQuery } from './live';
import {
  type PricedOrder,
  priceWithPromotions,
  readUnitsToGiveBack,
  writeTakenPromotions,
  writeUnitsGivenBack,
} from './order-promotions';
import { paths } from './paths';
import { shiftConverter } from './shift-converters';

export type Transaction = Parameters<Parameters<typeof runTransaction>[1]>[0];

// ------------------------------------------------------------------------------------ reads ----

/** One order, or null when it does not exist. Its customer, the office, or the driver carrying it. */
export function getOrder(d: string, orderId: string): Promise<Order | null> {
  return guarded(async () => {
    const snapshot = await getDoc(doc(db, paths.order(d, orderId)).withConverter(orderConverter));
    return snapshot.exists() ? snapshot.data() : null;
  });
}

/**
 * One order kept open: `onChange` runs with it (or null when it does not exist) when it starts and
 * each time it changes. Same rule as `getOrder`. Stop it when the order reaches a final status,
 * when the tab hides or the screen leaves. Cost: 1 read when it starts and 1 per change, plus 1
 * by the rules of each start.
 */
export function watchOrder(
  d: string,
  orderId: string,
  onChange: (order: Order | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchDocuments(
    [doc(db, paths.order(d, orderId)).withConverter(orderConverter)],
    ([order]) => onChange(order.exists() ? order.data() : null),
    onError,
  );
}

/**
 * The customer's orders at that distributor, newest first (index `orders (customerUid,
 * createdAt desc)`). Cost: one read per order (one when there is none).
 */
export function listCustomerOrders(
  d: string,
  customerUid: string,
  pageSize = ORDERS_QUERY_LIMIT,
): Promise<Order[]> {
  return listOrders(d, [where('customerUid', '==', customerUid)], pageSize);
}

/**
 * The orders still in progress (`ALIVE`), newest first: the board of the owner and the
 * dispatcher (index `orders (status, createdAt desc)`). Cost: one read per order, plus 1 by the
 * rules.
 */
export function listAliveOrders(d: string, pageSize = ORDERS_QUERY_LIMIT): Promise<Order[]> {
  return listOrders(d, [where('status', 'in', [...ALIVE])], pageSize);
}

/**
 * The orders a driver carries in `statuses` (by default those in `WITH_DRIVER`), newest first
 * (index `orders (driverUid, status, createdAt desc)`). The driver itself, or the office. Cost:
 * one read per order, plus 1 by the rules.
 */
export function listDriverOrders(
  d: string,
  driverUid: string,
  statuses: readonly OrderStatus[] = WITH_DRIVER,
  pageSize = ORDERS_QUERY_LIMIT,
): Promise<Order[]> {
  const filters = [where('driverUid', '==', driverUid), where('status', 'in', [...statuses])];
  return listOrders(d, filters, pageSize);
}

/**
 * Whether the driver carries an order in `WITH_DRIVER` (`arrived` included: glp-domain §6.7).
 * The office only. Cost: 1 read, plus 1 by the rules.
 */
export async function carriesAnOrder(d: string, driverUid: string): Promise<boolean> {
  return (await listDriverOrders(d, driverUid, WITH_DRIVER, 1)).length > 0;
}

/**
 * The pending orders, newest first: what a driver on an approved shift may accept (PLAN 4.5),
 * and the office's queue (index `orders (status, createdAt desc)`). A driver without an approved
 * shift is refused. Cost: one read per order, plus 1 by the rules (3 for a driver).
 */
export function listPendingOrders(d: string, pageSize = ORDERS_QUERY_LIMIT): Promise<Order[]> {
  return listOrders(d, [where('status', '==', 'pending')], pageSize);
}

function latestOrders(d: string, filters: ReturnType<typeof where>[], pageSize: number) {
  const orders = collection(db, paths.orders(d)).withConverter(orderConverter);
  return query(orders, ...filters, orderBy('createdAt', 'desc'), limit(pageSize));
}

function listOrders(
  d: string,
  filters: ReturnType<typeof where>[],
  pageSize: number,
): Promise<Order[]> {
  return guarded(async () =>
    (await getDocs(latestOrders(d, filters, pageSize))).docs.map((o) => o.data()),
  );
}

/**
 * `listAliveOrders` kept open: `onChange` runs with the whole list when it starts and each time
 * an order enters, changes or leaves it. The same query (status filter, limit). The owner and
 * the dispatcher. Cost: see `watchQuery`: up to 50 reads (+1 by the rules) when it starts, then
 * one per order that changes. Stop it when the screen is hidden or leaves.
 */
export function watchAliveOrders(
  d: string,
  onChange: (orders: Order[]) => void,
  onError: (error: unknown) => void,
  pageSize = ORDERS_QUERY_LIMIT,
): Unsubscribe {
  return watchQuery(
    latestOrders(d, [where('status', 'in', [...ALIVE])], pageSize),
    onChange,
    onError,
  );
}

/** Most orders a driver's live query holds: one is carried at a time, the rest is margin. */
const DRIVER_WATCH_LIMIT = 3;

/**
 * Follows one filtered, limited query live (never a whole collection). Cost: one read per order
 * when it starts and one per order that changes after, plus the rules' reads once at the start.
 * An empty answer from the local cache is not reported while online: it may only be stale. The
 * server confirming that empty list changes no document, only the metadata, so those changes are
 * asked for: without them a driver with nothing in hand would wait for ever after a reload.
 * Call the returned function to stop; a listener left open keeps being billed.
 */
function watchOrders(
  d: string,
  filters: ReturnType<typeof where>[],
  pageSize: number,
  onChange: (orders: Order[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const orders = collection(db, paths.orders(d)).withConverter(orderConverter);
  const latest = query(orders, ...filters, orderBy('createdAt', 'desc'), limit(pageSize));
  let hasReported = false;
  return onSnapshot(
    latest,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.empty && snapshot.metadata.fromCache && navigator.onLine) return;
      // Nothing but the metadata changed since the last report: the screen has it already.
      if (hasReported && snapshot.docChanges().length === 0) return;
      hasReported = true;
      try {
        onChange(snapshot.docs.map((order) => order.data()));
      } catch (error) {
        onError(toDataError(error));
      }
    },
    (error) => onError(toDataError(error)),
  );
}

/** `listPendingOrders`, followed live: what a driver on an approved shift may accept. */
export function watchPendingOrders(
  d: string,
  onChange: (orders: Order[]) => void,
  onError: (error: unknown) => void,
  pageSize = ORDERS_QUERY_LIMIT,
): Unsubscribe {
  return watchOrders(d, [where('status', '==', 'pending')], pageSize, onChange, onError);
}

/** `listDriverOrders` (by default in `WITH_DRIVER`), followed live: the order in hand. */
export function watchDriverOrders(
  d: string,
  driverUid: string,
  onChange: (orders: Order[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const filters = [where('driverUid', '==', driverUid), where('status', 'in', [...WITH_DRIVER])];
  return watchOrders(d, filters, DRIVER_WATCH_LIMIT, onChange, onError);
}

// ---------------------------------------------------------------------------------- contacts ----
// Who receives an order and where, apart from the order (user 2026-11-22 (d); `readsContact` in
// the domain): its customer and the office always, a driver only while the order is with it.

/** Most ids one `in` filter takes. */
const IDS_PER_QUERY = 30;

/**
 * The contact of one order, or null when it does not exist. Its customer, the office, or the
 * driver carrying it now (`PermissionDeniedError` for anyone else, also for the driver once the
 * order left it). Cost: 1 read, plus 1 by the rules for the office, 2 for a driver.
 */
export function getOrderContact(d: string, orderId: string): Promise<OrderContact | null> {
  return guarded(async () => {
    const snapshot = await getDoc(
      doc(db, paths.orderContact(d, orderId)).withConverter(orderContactConverter),
    );
    return snapshot.exists() ? snapshot.data() : null;
  });
}

/**
 * The contacts of a page of orders, for the owner and the dispatcher (an `in` query by id, 30
 * at a time; no index needed). Cost: one read per contact found (one per query when none), plus
 * 1 by the rules per query.
 */
export function listOrderContacts(d: string, orderIds: readonly string[]): Promise<OrderContact[]> {
  return guarded(async () => {
    const contacts = collection(db, paths.orderContacts(d)).withConverter(orderContactConverter);
    const ids = [...new Set(orderIds)];
    const pages = [];
    for (let start = 0; start < ids.length; start += IDS_PER_QUERY) {
      const page = ids.slice(start, start + IDS_PER_QUERY);
      pages.push(getDocs(query(contacts, where(documentId(), 'in', page), limit(page.length))));
    }
    return (await Promise.all(pages)).flatMap((page) => page.docs.map((found) => found.data()));
  });
}

/**
 * The customer's own contacts at that distributor, newest first: the same page as
 * `listCustomerOrders` (index `orderContacts (customerUid, createdAt desc)`). Cost: one read per
 * contact (one when there is none).
 */
export function listCustomerOrderContacts(
  d: string,
  customerUid: string,
  pageSize = ORDERS_QUERY_LIMIT,
): Promise<OrderContact[]> {
  return guarded(async () => {
    const contacts = collection(db, paths.orderContacts(d)).withConverter(orderContactConverter);
    const latest = query(
      contacts,
      where('customerUid', '==', customerUid),
      orderBy('createdAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(latest)).docs.map((contact) => contact.data());
  });
}

/**
 * The log of an order, oldest first. Whoever reads its contact (its notes may name the
 * customer): not a driver that only sees it pending. Cost: one read per entry, +1 (+2 for staff).
 */
export function listOrderHistory(d: string, orderId: string): Promise<OrderLogEntry[]> {
  return guarded(async () => {
    const log = collection(db, paths.orderHistory(d, orderId)).withConverter(
      orderLogEntryConverter,
    );
    const entries = query(log, orderBy('at', 'asc'), limit(ORDER_HISTORY_LIMIT));
    return (await getDocs(entries)).docs.map((entry) => entry.data());
  });
}

// --------------------------------------------------------------------------------- creation ----

/** What every new order carries besides who receives it: the lines and how they were priced. */
interface OrderPricingRequest {
  lines: readonly LineRequest[];
  /** The live promotions the person saw (PLAN 4.2); empty when there are none. */
  promotions: readonly Promotion[];
  /** The total on screen: the order is never written for another one. */
  shownTotalCents: number;
}

export interface AppOrderRequest extends ContactDetails, OrderPricingRequest {
  distributorId: string;
  customerUid: string;
}

/**
 * A customer orders from the app (PLAN 4.2): inside the coverage circle, within the
 * distributor's `maxCylindersPerOrder`, at the catalogue's list price of the moment with the
 * promotions in force applied and frozen in the lines (user 2026-12-13), with no other live order
 * there. One transaction writes the order, its contact, its first log entry, the customer's
 * `liveOrders` document and the `soldUnits` of each promotion it takes (the rules accept none
 * without the others). Returns the id. Throws `OrderNotCreatedError` with the domain's reason
 * (the distributor does not take orders, another order is alive, outside the circle, the lines),
 * `PricesChangedError` (the total is no longer the one shown), `PermissionDeniedError` (a product
 * left the sale or a promotion ended meanwhile, no profile), `OrderRushError` (too many orders at
 * that moment over the same promotion: send it again) or `OfflineError` (see `runCreation`).
 * Cost: 3 reads +
 * one per product and per promotion taken (+1 with a previous order) and 4 writes + one per
 * promotion; the rules add 6 + 2 + 3 + one per promotion + one per product, and 1 + one per
 * product for each promotion.
 */
export async function placeAppOrder(request: AppOrderRequest): Promise<string> {
  const { distributorId: d, customerUid } = request;
  const orderRef = doc(collection(db, paths.orders(d)));
  await runCreation(async (tx) => {
    const profile = await readProfile(tx, d);
    if (!profile?.acceptingOrders) throw new OrderNotCreatedError('notAcceptingOrders');
    const liveRef = doc(db, paths.liveOrder(d, customerUid));
    const hasAliveOrder = await hasAliveOrderAt(tx, d, liveRef);
    const products = await readProducts(tx, d, request.lines);
    const refusal = creationRefusal({
      role: 'customer',
      writable: profile.acceptingOrders,
      acceptingOrders: profile.acceptingOrders,
      maxCylindersPerOrder: profile.maxCylindersPerOrder,
      lines: request.lines,
      products,
      hasAliveOrder,
      plant: profile.plant,
      coverageRadiusKm: profile.coverageRadiusKm,
      destination: request.address.point,
    });
    if (refusal) throw new OrderNotCreatedError(refusal);
    const priced = await priceWithPromotions(tx, d, { ...request, products }, new Date());
    writeNewOrder(tx, orderRef, { request, profile, priced, customerUid, byRole: 'customer' });
    tx.set(liveRef, { orderId: orderRef.id, updatedAt: serverTimestamp() });
    return { takesPromotions: priced.taken.length > 0 };
  });
  return orderRef.id;
}

export interface PhoneOrderRequest extends ContactDetails, OrderPricingRequest {
  distributorId: string;
  /**
   * The id the form reserved with `reserveOrderId`. A retry after a lost answer sends the same
   * one, and finding it already written means the call was taken: no second order.
   */
  orderId?: string;
  /** The owner or the dispatcher taking the call. */
  authorUid: string;
}

/**
 * The owner or the dispatcher takes an order by phone (PLAN 4.4): no customer account, up to
 * `MAX_PHONE_ORDER_CYLINDERS`, and outside the coverage circle when it must be — the order then
 * says so (`outsideCoverage`, "Fuera de tu zona"; user, 2026-10-16). The promotions in force
 * apply on their own, as in the app (marketing D14). Same transaction as `placeAppOrder`, without
 * a live order. Throws `OrderNotCreatedError` (`notAllowed` for a driver, `readOnly`, the lines),
 * `PricesChangedError`, `PermissionDeniedError`, `OrderRushError` or `OfflineError`. Cost: 3 reads + one per
 * product and per promotion taken (+1 with a reserved id), and 3 writes + one per promotion; the rules add 4 + 4 + one
 * per product + one per promotion, and 1 + one per product for each promotion.
 */
export async function takePhoneOrder(request: PhoneOrderRequest): Promise<string> {
  const { distributorId: d, authorUid } = request;
  const orderRef = request.orderId
    ? doc(db, paths.orders(d), request.orderId)
    : doc(collection(db, paths.orders(d)));
  await runCreation(async (tx) => {
    if (request.orderId && (await tx.get(orderRef)).exists()) return { takesPromotions: false };
    const author = await tx.get(doc(db, paths.member(d, authorUid)).withConverter(memberConverter));
    if (!author.exists() || !author.data().active) throw new PermissionDeniedError();
    const control = await tx.get(
      doc(db, paths.distributorControl(d)).withConverter(controlConverter),
    );
    const profile = await readProfile(tx, d);
    if (!control.exists() || !profile) throw new PermissionDeniedError();
    const products = await readProducts(tx, d, request.lines);
    const refusal = creationRefusal({
      role: author.data().role,
      writable: isWritable(control.data(), new Date()),
      acceptingOrders: profile.acceptingOrders,
      maxCylindersPerOrder: profile.maxCylindersPerOrder,
      lines: request.lines,
      products,
      hasAliveOrder: false,
      plant: profile.plant,
      coverageRadiusKm: profile.coverageRadiusKm,
      destination: request.address.point,
    });
    if (refusal) throw new OrderNotCreatedError(refusal);
    const byRole = author.data().role;
    const priced = await priceWithPromotions(tx, d, { ...request, products }, new Date());
    writeNewOrder(tx, orderRef, {
      request,
      profile,
      priced,
      customerUid: null,
      byRole,
      authorUid,
    });
    return { takesPromotions: priced.taken.length > 0 };
  });
  return orderRef.id;
}

/** What one run of a creation transaction wrote: whether it took promotions. */
interface CreationRun {
  takesPromotions: boolean;
}

/**
 * Runs of a creation transaction before it gives up because others keep writing the same
 * documents (a promotion many take at once). The SDK's default is 5; 25 orders taking the same
 * promotion at the same moment needed 80 runs between them (measured 2026-12-17).
 */
const CREATION_ATTEMPTS = 10;

/** What the server answers when a transaction kept finding its reads changed by others. */
const CROWDED_CODES = ['aborted', 'failed-precondition'];

/**
 * Runs the transaction that creates an order (PLAN §11, 2026-12-17). Two answers of a crowded
 * moment are told apart from a real refusal:
 * - Others kept changing what it read (a promotion many take at once) and the runs ran out:
 *   `OrderRushError`, "try again in a few seconds".
 * - It took a promotion and the rules refused it: they judge the promotion as it is when the
 *   write arrives, before a stale reading can make it run again, so a promotion whose last units
 *   others took at that moment is refused as permission-denied. It runs once more, reading
 *   again: then it says `PricesChangedError` (the total without those units), succeeds, or the
 *   refusal stands (it was not the promotion).
 */
async function runCreation(write: (tx: Transaction) => Promise<CreationRun>): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    let run: CreationRun = { takesPromotions: false };
    try {
      await guarded(() =>
        runTransaction(
          db,
          async (tx) => {
            run = await write(tx);
          },
          { maxAttempts: CREATION_ATTEMPTS },
        ),
      );
      return;
    } catch (error) {
      if (CROWDED_CODES.includes(firebaseCodeOf(error) ?? '')) {
        throw new OrderRushError({ cause: error });
      }
      const mayBeTheLastUnits = error instanceof PermissionDeniedError && run.takesPromotions;
      if (!mayBeTheLastUnits || attempt > 1) throw error;
    }
  }
}

/** A fresh order id for a form to keep across retries (see `PhoneOrderRequest.orderId`). */
export function reserveOrderId(d: string): string {
  return doc(collection(db, paths.orders(d))).id;
}

async function readProfile(tx: Transaction, d: string): Promise<PublicDistributor | null> {
  try {
    const profile = await tx.get(
      doc(db, paths.distributor(d)).withConverter(publicDistributorConverter),
    );
    return profile.exists() ? profile.data() : null;
  } catch (error) {
    // A visitor cannot read a profile that does not take orders. Anything else (a lost
    // connection) is not "it does not take orders" and must say what it is.
    if (firebaseCodeOf(error) === 'permission-denied') return null;
    throw error;
  }
}

/** The customer's previous app order there is still alive. */
async function hasAliveOrderAt(
  tx: Transaction,
  d: string,
  liveRef: DocumentReference,
): Promise<boolean> {
  const live = await tx.get(liveRef);
  const orderId: unknown = live.data()?.orderId;
  if (typeof orderId !== 'string') return false;
  const previous = await tx.get(doc(db, paths.order(d, orderId)).withConverter(orderConverter));
  return previous.exists() && isAlive(previous.data().status);
}

/** The products the lines name, read in the transaction so a price change makes it retry. */
async function readProducts(
  tx: Transaction,
  d: string,
  lines: readonly LineRequest[],
): Promise<Product[]> {
  const ids = [...new Set(lines.map((line) => line.productId))];
  const read = await Promise.all(
    ids.map((id) => tx.get(doc(db, paths.product(d, id)).withConverter(productConverter))),
  );
  return read.filter((product) => product.exists()).map((product) => product.data());
}

interface NewOrder {
  request: ContactDetails;
  profile: PublicDistributor;
  /** The frozen lines and the promotions they take (`priceWithPromotions`). */
  priced: PricedOrder;
  /** Null for a phone order: no account is tied to an order it did not place. */
  customerUid: string | null;
  byRole: OrderActorRole;
  /** The member taking a phone order; the customer itself otherwise. */
  authorUid?: string;
}

/**
 * The order, its contact and its first log entry, as the rules expect them (PLAN 4.3; the contact
 * apart since 2026-11-22: the order carries only the zone of the address).
 */
function writeNewOrder(tx: Transaction, orderRef: DocumentReference, order: NewOrder): void {
  const { request, profile, priced, customerUid, byRole } = order;
  const createdBy = order.authorUid ?? customerUid ?? '';
  const { lines } = priced;
  const destination = request.address.point;
  const entryRef = doc(collection(db, paths.orderHistory(profile.id, orderRef.id)));
  tx.set(orderRef, {
    status: 'pending',
    origin: originFor(byRole),
    customerUid,
    zone: zoneOf(destination),
    lines,
    currency: profile.currency,
    totalCents: orderTotals(lines).totalCents,
    outsideCoverage: customerUid ? false : isOutsideCoverage({ ...profile, destination }),
    promisedMinutes: promisedMinutesFor(profile.plant, destination),
    driverUid: null,
    shiftId: null,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    lastEntryId: entryRef.id,
  });
  tx.set(doc(db, paths.orderContact(profile.id, orderRef.id)), {
    customerUid,
    customerName: request.customerName,
    customerPhone: request.customerPhone,
    address: {
      point: { lat: destination.lat, lng: destination.lng },
      line: request.address.line,
      reference: request.address.reference,
    },
    createdAt: serverTimestamp(),
  });
  const entry = creationEntry({ createdBy, createdAt: new Date() }, byRole);
  tx.set(entryRef, { ...entry, at: serverTimestamp() });
  writeTakenPromotions(tx, profile.id, orderRef.id, priced.taken);
}

// -------------------------------------------------------------------------- changes of status ----

/** One change of status, as the person asked for it on screen. */
export interface StatusChange {
  distributorId: string;
  orderId: string;
  actor: OrderActor;
  /** The status the person saw: nothing is written when the order moved meanwhile. */
  from: OrderStatus;
  /** Giving the order to a driver goes through `giveOrderToDriver`, which reads its shift. */
  to: Exclude<OrderStatus, 'assigned'>;
  /** `→ cancelled`: the order keeps the reason; the log entry, the reason and the note. */
  cancellation?: CancellationRequest;
  /** Taking the driver off, or reassigning. */
  note?: string;
  /** `arrived → delivered`. */
  payment?: Payment;
}

/**
 * Moves an order to another status (glp-domain §1) and writes its log entry, in one
 * transaction that reads the order first, so the change is judged against the status it writes
 * over. Cancelling also gives each promotion the order took its units back (user 2026-12-13).
 * Delivering also adds the order's units to its shift's counter (`soldLoad`, PLAN 5.4) and is
 * refused before 30 s after "Ya llegué" (`tooSoon`, also when the rules refuse a device whose
 * clock runs ahead: one more read, only then) or past the approved load (`overLoad`).
 * Not to give it to a driver: that is `giveOrderToDriver`. Throws `OrderChangedError` (it
 * moved meanwhile), `OrderTransitionError` with the domain's reason (`noYapePlin`: Yape or Plin
 * at a distributor with no Yape/Plin number), `PermissionDeniedError` or `OfflineError`.
 * Delivering costs one more read and one more write (the shift), and the rules 1 more; with
 * Yape or Plin, one more read (the public profile) and the rules 1 more. Cost: 1 read (2 for the staff: the control document) and 2 writes; the rules
 * add up to 4 + 3. Cancelling adds one read and one write per promotion of the lines, and the
 * rules 1 per promotion (2 for the order, 1 for the promotion).
 */
export async function changeOrderStatus(change: StatusChange): Promise<void> {
  const { distributorId: d, orderId, actor } = change;
  const orderRef = doc(db, paths.order(d, orderId));
  // Every check this side can make passed: a refusal now is the server's own judgement.
  let isCheckedHere = false;
  try {
    await guarded(() =>
      runTransaction(db, async (tx) => {
        const stored = await tx.get(orderRef.withConverter(orderConverter));
        if (!stored.exists()) throw new PermissionDeniedError();
        const order = stored.data();
        if (order.status !== change.from) throw new OrderChangedError();
        const writable = actor.role === 'customer' ? true : await isWritableNow(tx, d);
        const yapePlinPhone = paysByYapePlin(change) ? await readYapePlinPhone(tx, d) : null;
        const unitsBack = change.to === 'cancelled' ? await readUnitsToGiveBack(tx, d, order) : [];
        const counted = change.to === 'delivered' ? await readDeliveryCount(tx, d, order) : null;
        const now = new Date();
        const { patch, entry } = applyTransition(
          { ...change, order, writable, yapePlinPhone },
          now,
        );
        if (counted && isDeliveryTooSoon(order.arrivedAt, now)) {
          throw new OrderTransitionError('tooSoon');
        }
        isCheckedHere = true;
        const entryRef = doc(collection(db, paths.orderHistory(d, orderId)));
        tx.update(orderRef, {
          ...withServerTime(patch),
          updatedAt: serverTimestamp(),
          lastEntryId: entryRef.id,
        });
        tx.set(entryRef, { ...entry, at: serverTimestamp() });
        writeUnitsGivenBack(tx, d, orderId, unitsBack);
        if (counted) writeDeliveryCount(tx, d, orderId, counted);
      }),
    );
  } catch (error) {
    if (isCheckedHere && change.to === 'delivered' && error instanceof PermissionDeniedError) {
      if (await isStillAt(orderRef, change.from)) throw new OrderTransitionError('tooSoon');
    }
    throw error;
  }
}

/**
 * Whether a refused "Entregado" was the 30 s wait (field-tester, 2026-12-16): the rules judge it
 * with the server's clock, so a device whose clock runs ahead passes every check here and is
 * refused anyway. The order still in the status it was (`arrived`) after the refusal says it was the
 * wait. One read, only after a refusal; a failed read answers no (the original refusal stands).
 */
async function isStillAt(orderRef: DocumentReference, status: OrderStatus): Promise<boolean> {
  try {
    const snapshot = await getDoc(orderRef.withConverter(orderConverter));
    return snapshot.exists() && snapshot.data().status === status;
  } catch {
    return false;
  }
}

const paysByYapePlin = (change: StatusChange) =>
  change.to === 'delivered' && change.payment !== undefined && change.payment.method !== 'cash';

/**
 * The distributor's Yape/Plin number, read in the transaction only for a Yape or Plin delivery
 * (PLAN §11, 2026-12-16): without it the delivery is refused with `noYapePlin`, as the rules do.
 */
async function readYapePlinPhone(tx: Transaction, d: string): Promise<string | null> {
  const profile = await tx.get(
    doc(db, paths.distributor(d)).withConverter(publicDistributorConverter),
  );
  return profile.exists() ? profile.data().yapePlinPhone : null;
}

interface DeliveryCount {
  shiftId: string;
  soldLoad: Record<string, number>;
}

/**
 * The shift's delivery counter after this order (PLAN 5.4): read in the transaction, after the
 * order. Throws `OrderTransitionError('overLoad')` when the order takes it past the approved load,
 * and `PermissionDeniedError` for an order with no shift (the rules refuse it too).
 */
async function readDeliveryCount(tx: Transaction, d: string, order: Order): Promise<DeliveryCount> {
  if (order.shiftId === null) throw new PermissionDeniedError();
  const stored = await tx.get(doc(db, paths.shift(d, order.shiftId)).withConverter(shiftConverter));
  if (!stored.exists()) throw new PermissionDeniedError();
  const shift = stored.data();
  const sold = shift.soldLoad ?? {};
  if (deliveryOverload(shift.approvedLoad ?? {}, sold, order.lines).length > 0) {
    throw new OrderTransitionError('overLoad');
  }
  return { shiftId: shift.id, soldLoad: soldLoadAfter(sold, order.lines) };
}

function writeDeliveryCount(tx: Transaction, d: string, orderId: string, count: DeliveryCount) {
  tx.update(doc(db, paths.shift(d, count.shiftId)), {
    soldLoad: count.soldLoad,
    lastDeliveredOrderId: orderId,
    updatedAt: serverTimestamp(),
  });
}

/**
 * The customer's own cancellation does not depend on it (decided by the user on 2026-10-16):
 * only the staff reads the control document.
 */
export async function isWritableNow(tx: Transaction, d: string): Promise<boolean> {
  const control = await tx.get(
    doc(db, paths.distributorControl(d)).withConverter(controlConverter),
  );
  return control.exists() && isWritable(control.data(), new Date());
}

/** The timestamps of a change are the server's: the rules demand `request.time`. */
export function withServerTime(patch: ReturnType<typeof applyTransition>['patch']) {
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => [
      key,
      value instanceof Date ? serverTimestamp() : value,
    ]),
  );
}
