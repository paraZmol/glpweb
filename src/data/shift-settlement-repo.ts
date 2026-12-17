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
import type { Order } from '../domain/orders/order';
import { SETTLEMENTS_QUERY_LIMIT } from '../domain/shifts/constants';
import { ShiftNotFoundError, ShiftSettlementError } from '../domain/shifts/errors';
import { endOdometerIssue, settledStartOdometerIssue } from '../domain/shifts/lifecycle';
import {
  prepareSettlement,
  returnMovementIdOf,
  type SettlementCount,
  type SettlementLine,
  settlementRefusal,
  type ShiftSettlement,
} from '../domain/shifts/settlement';
import type { Shift } from '../domain/shifts/shift';
import { isTallyComplete, shiftTally, type ShiftTally } from '../domain/shifts/tally';
import { applyStockChange } from '../domain/stock/plant-stock';
import { InvalidInputError, PermissionDeniedError } from '../domain/tenancy/errors';
import type { FieldIssueCode } from '../domain/tenancy/field-checks';
import { memberConverter, orderConverter, plantStockConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { isWritableNow, type Transaction } from './orders-repo';
import { paths } from './paths';
import {
  shiftConverter,
  shiftSettlementConverter,
  vehicleOdometerConverter,
} from './shift-converters';
import { getShift, type ShiftActor } from './shifts-repo';

// The end of a shift (PLAN 5.5, user 2026-12-15): the orders it delivered and the driver's
// "cuadre", and the owner's settlement, which closes the shift in one transaction with the
// cylinders back to the plant and the odometer of the vehicle.

// ------------------------------------------------------------------------------------ reads ----

/** A page of a shift's deliveries: a busy truck may deliver more than one page in a day. */
const DELIVERED_PAGE = ORDERS_QUERY_LIMIT;

/**
 * Every order the shift delivered, newest first, page by page (index `orders (driverUid, shiftId,
 * status, createdAt desc)`). For the owner (the settlement) and the driver of the shift (its
 * "cuadre"); not for the dispatcher, who has no settlement to make (glp-domain §6.14), although
 * the rules let the office read orders. Cost: one read per order (one when there is none), plus
 * 1 by the rules per page.
 */
export function listShiftDeliveries(
  d: string,
  shift: Pick<Shift, 'id' | 'driverUid'>,
): Promise<Order[]> {
  return guarded(async () => {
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
}

/**
 * The "cuadre" of a shift (glp-domain §4): went out with, delivered, still has, empties to bring
 * back, collected by method, cash to hand over. For the owner and the driver of the shift, not
 * the dispatcher (see `listShiftDeliveries`). Cost: see `listShiftDeliveries`.
 */
export async function tallyOfShift(d: string, shift: Shift): Promise<ShiftTally> {
  return shiftTally(shift, await listShiftDeliveries(d, shift));
}

/**
 * The settlement of a shift, or null while it has none. The owner, or the driver of that shift
 * (glp-domain §6.14). Cost: 1 read, plus 1 by the rules.
 */
export function getSettlement(d: string, shiftId: string): Promise<ShiftSettlement | null> {
  return guarded(async () => {
    const settlement = await getDoc(
      doc(db, paths.shiftSettlement(d, shiftId)).withConverter(shiftSettlementConverter),
    );
    return settlement.exists() ? settlement.data() : null;
  });
}

/**
 * A driver's settlements, newest first (index `shiftSettlements (driverUid, settledAt desc)`).
 * That driver itself or the owner. Cost: one read per settlement, plus 1 by the rules.
 */
export function listDriverSettlements(
  d: string,
  driverUid: string,
  pageSize = SETTLEMENTS_QUERY_LIMIT,
): Promise<ShiftSettlement[]> {
  return guarded(async () => {
    const own = query(
      collection(db, paths.shiftSettlements(d)).withConverter(shiftSettlementConverter),
      where('driverUid', '==', driverUid),
      orderBy('settledAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(own)).docs.map((settlement) => settlement.data());
  });
}

// ---------------------------------------------------------------------------------- settle ----

export interface ShiftSettling {
  distributorId: string;
  shiftId: string;
  /** The owner. */
  actor: ShiftActor;
  /** What the owner counted. */
  count: SettlementCount;
  /**
   * The arrival odometer as the owner corrects it; absent keeps the one the shift came back
   * with. Whole km, from the departure's up to `MAX_SHIFT_KM` more (`endOdometerIssue`).
   */
  endOdometerKm?: number;
  /**
   * The departure odometer as the owner corrects it (rules-breaker, 2026-12-16); absent keeps
   * the one the shift was opened with. Changed, it is whole and not below the vehicle's last
   * settled arrival (`settledStartOdometerIssue`); the arrival is then judged against it.
   */
  startOdometerKm?: number;
}

/**
 * The owner settles a shift that came back (`closing → closed`, PLAN 5.5). Outside the
 * transaction it reads the shift's delivered orders (the expected empties and cash); then one
 * transaction, in the order distributor → shift → stock, checks the shift still waits, builds the
 * settlement (`prepareSettlement`) and writes it with the declared and the final departure and
 * arrival odometers, the shift `closed` with the final ones, the odometer of the vehicle (never
 * lowered) and, per product that came back, its stock plus the `shiftReturn` movement.
 * The rules accept none of them without the others. Worst case: 6 products, 15 writes and 17
 * documents read by the rules (member, control, shift, settlement, odometer, 6 movements, 6
 * stocks; the odometer is read with get and getAfter when the departure is corrected). Throws
 * `InvalidInputError` (the count, the note, `startOdometerKm`, `endOdometerKm`), `ShiftSettlementError` (`notOwner`,
 * `ownShift`, `readOnly`, `notClosing`, `ordersChanged`), `ShiftNotFoundError`, `PermissionDeniedError` or
 * `OfflineError`. Cost: 4 reads + one per delivered order + one per product; one more attempt
 * when the plant stock moved meanwhile.
 */
export async function settleShift(settling: ShiftSettling): Promise<void> {
  const seen = await getShift(settling.distributorId, settling.shiftId);
  if (!seen) throw new ShiftNotFoundError();
  const delivered = await listShiftDeliveries(settling.distributorId, seen);
  // A delivery committed between the pages would leave the counter and the orders apart.
  if (!isTallyComplete(seen.soldLoad, delivered)) throw new ShiftSettlementError('ordersChanged');
  try {
    await attemptSettlement(settling, delivered);
  } catch (error) {
    // Another movement of the plant stock committed first: the rules judge against the new
    // values and answer permission-denied. Once more, unless it was settled meanwhile.
    if (!(error instanceof PermissionDeniedError)) throw error;
    const now = await getShift(settling.distributorId, settling.shiftId).catch(() => null);
    if (now && now.status !== 'closing') throw new ShiftSettlementError('notClosing');
    await attemptSettlement(settling, delivered);
  }
}

async function attemptSettlement(settling: ShiftSettling, delivered: Order[]): Promise<void> {
  const { distributorId: d, shiftId, actor } = settling;
  await guarded(() =>
    runTransaction(db, async (tx) => {
      const member = await tx.get(
        doc(db, paths.member(d, actor.uid)).withConverter(memberConverter),
      );
      if (!member.exists() || !member.data().active) throw new PermissionDeniedError();
      const writable = await isWritableNow(tx, d);
      const shift = await readShift(tx, d, shiftId);
      const role = member.data().role;
      const refusal = settlementRefusal({ actorUid: actor.uid, role, writable, shift });
      if (refusal) throw new ShiftSettlementError(refusal);
      const prepared = prepareSettlement(settling.count, shiftTally(shift, delivered));
      if (!prepared.ok) throw new InvalidInputError(prepared.issues);
      const lastKm = await readOdometer(tx, d, shift.vehicle.vehicleId);
      const km = settledOdometers(settling, shift, lastKm);
      const returns = await readReturns(tx, d, prepared.value.lines);
      tx.set(doc(db, paths.shiftSettlement(d, shiftId)), {
        driverUid: shift.driverUid,
        ...prepared.value,
        ...km,
        settledBy: actor.uid,
        settledAt: serverTimestamp(),
      });
      tx.update(doc(db, paths.shift(d, shiftId)), {
        status: 'closed',
        startOdometerKm: km.startOdometerKm,
        endOdometerKm: km.endOdometerKm,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, paths.vehicleOdometer(d, shift.vehicle.vehicleId)), {
        km: Math.max(lastKm ?? 0, km.endOdometerKm),
        shiftId,
        updatedAt: serverTimestamp(),
      });
      const author = { uid: actor.uid, name: member.data().displayName };
      for (const back of returns) writeReturn(tx, { d, shiftId, author, ...back });
    }),
  );
}

/**
 * The odometers the settlement keeps, declared and final at both ends, or `InvalidInputError`:
 * the owner's corrections when given, else what the shift holds.
 */
function settledOdometers(settling: ShiftSettling, shift: Shift, lastKm: number | null) {
  const declaredStartKm = shift.startOdometerKm;
  const startKm = settling.startOdometerKm ?? declaredStartKm;
  const startIssue = settledStartOdometerIssue({ startKm, declaredStartKm, lastKm });
  if (startIssue) throw odometerError('startOdometerKm', startIssue);
  const endKm = settling.endOdometerKm ?? shift.endOdometerKm;
  if (endKm === null) throw odometerError('endOdometerKm', 'required');
  const endIssue = endOdometerIssue(endKm, startKm);
  if (endIssue) throw odometerError('endOdometerKm', endIssue);
  return {
    declaredStartOdometerKm: declaredStartKm,
    startOdometerKm: startKm,
    declaredEndOdometerKm: shift.endOdometerKm,
    endOdometerKm: endKm,
  };
}

function odometerError(
  field: 'startOdometerKm' | 'endOdometerKm',
  code: FieldIssueCode,
): InvalidInputError {
  return new InvalidInputError([{ field, code }]);
}

async function readShift(tx: Transaction, d: string, shiftId: string): Promise<Shift> {
  const shift = await tx.get(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
  if (!shift.exists()) throw new ShiftNotFoundError();
  return shift.data();
}

async function readOdometer(tx: Transaction, d: string, vehicleId: string) {
  const odometer = await tx.get(
    doc(db, paths.vehicleOdometer(d, vehicleId)).withConverter(vehicleOdometerConverter),
  );
  return odometer.exists() ? odometer.data() : null;
}

interface Return {
  productId: string;
  line: SettlementLine;
  stock: { full: number; empty: number };
}

/** The stock of each product that came back, read in the transaction (zero if never moved). */
function readReturns(
  tx: Transaction,
  d: string,
  lines: Readonly<Record<string, SettlementLine>>,
): Promise<Return[]> {
  const back = Object.entries(lines).filter(
    ([, line]) => line.returnedFull > 0 || line.emptiesReceived > 0,
  );
  return Promise.all(
    back.map(async ([productId, line]) => {
      const stock = await tx.get(
        doc(db, paths.plantStockOf(d, productId)).withConverter(plantStockConverter),
      );
      return { productId, line, stock: stock.exists() ? stock.data() : { full: 0, empty: 0 } };
    }),
  );
}

/** One product back to the plant: its stock and the `shiftReturn` movement. */
function writeReturn(
  tx: Transaction,
  back: Return & { d: string; shiftId: string; author: { uid: string; name: string } },
): void {
  const { d, shiftId, productId, line, stock, author } = back;
  const change = { fullDelta: line.returnedFull, emptyDelta: line.emptiesReceived };
  const after = applyStockChange(stock, change);
  const movementId = returnMovementIdOf(shiftId, productId);
  tx.set(doc(db, paths.plantStockOf(d, productId)), {
    ...after,
    lastMovementId: movementId,
    updatedAt: serverTimestamp(),
  });
  tx.set(doc(db, paths.stockMovement(d, movementId)), {
    kind: 'shiftReturn',
    productId,
    reason: 'settlement',
    note: null,
    shiftId,
    ...change,
    fullAfter: after.full,
    emptyAfter: after.empty,
    authorUid: author.uid,
    authorName: author.name,
    createdAt: serverTimestamp(),
  });
}
