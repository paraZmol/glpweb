import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
} from 'firebase/firestore';
import { ORDERS_QUERY_LIMIT } from '../domain/orders/constants';
import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderTransitionError,
} from '../domain/orders/errors';
import type { TransitionRequest } from '../domain/orders/guards';
import { applyTransition } from '../domain/orders/history';
import type { OrderLine } from '../domain/orders/lines';
import type { Order } from '../domain/orders/order';
import type { OrderActor } from '../domain/orders/transitions';
import { driverReadiness } from '../domain/shifts/readiness';
import type { Shift } from '../domain/shifts/shift';
import { takesOrders } from '../domain/shifts/status';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { orderConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { getOrder, isWritableNow, type Transaction, withServerTime } from './orders-repo';
import { paths } from './paths';
import { shiftConverter, shiftPointerConverter } from './shift-converters';

// Giving an order to a driver (PLAN 4.5): the driver accepting it, or the office assigning or
// reassigning it, always on the driver's approved shift (with the minimum of 5.1–5.2 brought
// forward on 2026-11-22). Apart from orders-repo.ts, which holds the other changes of status.

/** A driver accepting a pending order, or the office assigning or reassigning it. */
export interface OrderHandover {
  distributorId: string;
  orderId: string;
  /** The driver itself (accepting), or the owner or the dispatcher. */
  actor: OrderActor;
  /** `pending` to accept or assign; `assigned` to reassign to another driver. */
  from: 'pending' | 'assigned';
  driverUid: string;
  /** Reassigning needs one (user, 2026-10-16). */
  note?: string;
}

/**
 * Gives the order to a driver (PLAN 4.5): the driver accepting it, or the office assigning or
 * reassigning it. Outside the transaction it finds the driver's latest shift, the order it named
 * last and, only for a shift older than its delivery counter (`soldLoad`, PLAN 5.4), what that
 * shift delivered; then one transaction, in the order distributor → shift → order, judges the change
 * with the domain (shift approved, driver free, cylinders for the whole order: glp-domain §1)
 * and writes the order (`driverUid`, `shiftId`), its log entry and the shift naming the order.
 * The rules accept none without the others (PLAN §11, 2026-11-22). Two drivers at once: one
 * wins, the other gets `OrderAlreadyTakenError`. Throws also `OrderChangedError`,
 * `OrderTransitionError` (`driverNotOnShift`, `driverBusy`, `notEnoughStock`, …),
 * `PermissionDeniedError` or `OfflineError`. Cost: 4–5 reads (+ one per order it delivered in
 * a shift older than its counter), 3 writes; the rules add up to 5 + 3 + 4.
 */
export async function giveOrderToDriver(handover: OrderHandover): Promise<void> {
  const { distributorId: d, driverUid } = handover;
  const shiftId = await readLatestShiftId(d, driverUid);
  const shift = shiftId === null ? null : await readShiftOutside(d, shiftId);
  const delivered = shift ? await deliveredLinesOf(d, shift) : { current: null, lines: [] };
  try {
    await guarded(() =>
      runTransaction(db, async (tx) => {
        const writable = await isWritableNow(tx, d);
        const current = shift ? await readShiftIn(tx, d, shift.id) : null;
        const readiness = driverReadiness({
          driverUid,
          shift: current,
          currentOrder: delivered.current,
          deliveredLines: delivered.lines,
        });
        // Before reading the order: a driver without an approved shift cannot read it.
        if (!writable) throw new OrderTransitionError('readOnly');
        if (!readiness.shiftApproved) throw new OrderTransitionError('driverNotOnShift');
        const order = await readOrderIn(tx, d, handover.orderId);
        if (order.status !== handover.from) throw lostTo(handover);
        const assignee = { uid: driverUid, readiness };
        writeHandover(tx, d, { ...handover, to: 'assigned', assignee, order, writable });
      }),
    );
  } catch (error) {
    const onShift = shift !== null && shift.driverUid === driverUid && takesOrders(shift.status);
    if (error instanceof PermissionDeniedError) await explainRefusal(handover, onShift, error);
    throw error;
  }
}

/** The order, its log entry and the shift naming the order: the three writes the rules tie. */
function writeHandover(
  tx: Transaction,
  d: string,
  change: TransitionRequest & { order: Pick<Order, 'id'> },
): void {
  const { patch, entry } = applyTransition(change, new Date());
  const entryRef = doc(collection(db, paths.orderHistory(d, change.order.id)));
  tx.update(doc(db, paths.order(d, change.order.id)), {
    ...withServerTime(patch),
    updatedAt: serverTimestamp(),
    lastEntryId: entryRef.id,
  });
  tx.set(entryRef, { ...entry, at: serverTimestamp() });
  tx.update(doc(db, paths.shift(d, change.assignee?.readiness.shiftId ?? '')), {
    currentOrderId: change.order.id,
    updatedAt: serverTimestamp(),
  });
}

/** The order is no longer where the person saw it: taken by someone first, or moved. */
function lostTo(handover: OrderHandover): Error {
  return handover.from === 'pending' ? new OrderAlreadyTakenError() : new OrderChangedError();
}

/**
 * When two take the same order at once, the rules judge the second write against the first and
 * answer permission-denied, and a driver on its approved shift can no longer even read an order
 * another one took. If the order moved, that is what the person is told; otherwise the refusal
 * stands (someone outside the distributor, a driver without its shift).
 */
async function explainRefusal(
  handover: OrderHandover,
  onShift: boolean,
  refusal: Error,
): Promise<never> {
  const now = await getOrder(handover.distributorId, handover.orderId).catch(() => null);
  const unreadableToItsDriver = now === null && onShift && handover.actor.role === 'driver';
  if (unreadableToItsDriver || (now !== null && now.status !== handover.from)) {
    throw lostTo(handover);
  }
  throw refusal;
}

async function readLatestShiftId(d: string, driverUid: string): Promise<string | null> {
  return guarded(async () => {
    const pointer = await getDoc(
      doc(db, paths.driverShift(d, driverUid)).withConverter(shiftPointerConverter),
    );
    return pointer.exists() ? pointer.data() : null;
  });
}

async function readShiftOutside(d: string, shiftId: string): Promise<Shift | null> {
  return guarded(async () => {
    const shift = await getDoc(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
    return shift.exists() ? shift.data() : null;
  });
}

async function readShiftIn(tx: Transaction, d: string, shiftId: string): Promise<Shift | null> {
  const shift = await tx.get(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
  return shift.exists() ? shift.data() : null;
}

async function readOrderIn(tx: Transaction, d: string, orderId: string): Promise<Order> {
  const stored = await tx.get(doc(db, paths.order(d, orderId)).withConverter(orderConverter));
  if (!stored.exists()) throw new PermissionDeniedError();
  return stored.data();
}

/** A page of a shift's deliveries: a busy truck may deliver more than one page in a day. */
const DELIVERED_PAGE = ORDERS_QUERY_LIMIT;

/**
 * What decides whether the driver is free and what it still carries: the last order given to
 * its shift (null when it can no longer read it: then it is not its order any more) and, for a
 * shift older than its delivery counter, the lines of every order it delivered in the shift
 * (index `orders (driverUid, shiftId, status, createdAt desc)`); a shift with the counter is
 * judged by the counter read in the transaction. Read outside the transaction (queries cannot run
 * inside one): the driver carries one order at a time, so only that one can be delivered
 * meanwhile, and it is counted here when it was.
 */
async function deliveredLinesOf(d: string, shift: Shift) {
  const current = shift.currentOrderId ? await readOwnOrder(d, shift.currentOrderId) : null;
  if (shift.soldLoad !== null) return { current, lines: [] };
  const orders = await guarded(async () => {
    const found: Order[] = [];
    for (;;) {
      const last = found.at(-1);
      const next = query(
        collection(db, paths.orders(d)).withConverter(orderConverter),
        where('driverUid', '==', shift.driverUid),
        where('shiftId', '==', shift.id),
        where('status', '==', 'delivered'),
        orderBy('createdAt', 'desc'),
        ...(last ? [startAfter(last.createdAt)] : []),
        limit(DELIVERED_PAGE),
      );
      const page = (await getDocs(next)).docs.map((order) => order.data());
      found.push(...page);
      if (page.length < DELIVERED_PAGE) return found;
    }
  });
  const counted = new Set(orders.map((order) => order.id));
  const deliveredMeanwhile =
    current?.status === 'delivered' && current.shiftId === shift.id && !counted.has(current.id)
      ? [current]
      : [];
  const lines: OrderLine[] = [...orders, ...deliveredMeanwhile].flatMap((order) => order.lines);
  return { current, lines };
}

/** The order, or null when the caller cannot read it (a driver: it is not its order any more). */
async function readOwnOrder(d: string, orderId: string): Promise<Order | null> {
  try {
    return await getOrder(d, orderId);
  } catch (error) {
    if (error instanceof PermissionDeniedError) return null;
    throw error;
  }
}
