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
  where,
} from 'firebase/firestore';
import { SETTLED_SHIFTS_LIMIT, SHIFTS_QUERY_LIMIT } from '../domain/shifts/constants';
import {
  approvalRefusal,
  canDecideShifts,
  departureMovementIdOf,
  prepareRejectionNote,
  rejectionRefusal,
} from '../domain/shifts/decision';
import {
  ShiftDecisionError,
  ShiftNotFoundError,
  ShiftNotOpenedError,
} from '../domain/shifts/errors';
import { loadLines, plantShortfall } from '../domain/shifts/load';
import {
  type Fleet,
  openingRefusal,
  prepareShiftOpening,
  type ShiftOpeningInput,
} from '../domain/shifts/opening';
import type { Load, Shift } from '../domain/shifts/shift';
import { OPEN_SHIFT_STATUSES, type ShiftStatus } from '../domain/shifts/status';
import { applyStockChange } from '../domain/stock/plant-stock';
import { InvalidInputError, PermissionDeniedError } from '../domain/tenancy/errors';
import type { MemberRole } from '../domain/tenancy/types';
import { isWritable } from '../domain/tenancy/status';
import {
  controlConverter,
  helperConverter,
  memberConverter,
  plantStockConverter,
  vehicleConverter,
} from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { type Unsubscribe, watchDocuments, watchQuery } from './live';
import type { OnAnswer } from './live-answers';
import { paths } from './paths';
import {
  shiftConverter,
  shiftPointerConverter,
  vehicleOdometerConverter,
} from './shift-converters';

// Shifts (PLAN 5.1–5.2): the driver opens one, the owner or the dispatcher approves its departure
// (the plant stock goes down in the same transaction) or rejects it. Pausing and bringing it back
// are in shift-lifecycle-repo.ts, the settlement in shift-settlement-repo.ts (PLAN 5.3, 5.5).

type Transaction = Parameters<Parameters<typeof runTransaction>[1]>[0];

/** Who acts, with the role its member holds. */
export interface ShiftActor {
  uid: string;
  role: MemberRole;
}

// ------------------------------------------------------------------------------------ reads ----

/** One shift, or null. The office, or its driver. Cost: 1 read, plus 1 by the rules. */
export function getShift(d: string, shiftId: string): Promise<Shift | null> {
  return guarded(async () => {
    const shift = await getDoc(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
    return shift.exists() ? shift.data() : null;
  });
}

/** The id of the driver's latest shift there (open or not), or null when it never opened one. */
export function latestShiftIdOf(d: string, driverUid: string): Promise<string | null> {
  return guarded(async () => {
    const pointer = await getDoc(
      doc(db, paths.driverShift(d, driverUid)).withConverter(shiftPointerConverter),
    );
    return pointer.exists() ? pointer.data() : null;
  });
}

/**
 * The driver's latest shift there, or null. The driver itself or the office. Cost: 2 reads
 * (pointer and shift), plus 1 by the rules for the office.
 */
export async function latestShiftOf(d: string, driverUid: string): Promise<Shift | null> {
  const id = await latestShiftIdOf(d, driverUid);
  return id === null ? null : getShift(d, id);
}

/**
 * The shifts still open (requested, approved, paused), newest first: what the office has to
 * decide and who is out (index `shifts (status, createdAt desc)`). Cost: one read per shift
 * (one when there is none), plus 1 by the rules.
 */
export function listOpenShifts(d: string): Promise<Shift[]> {
  return guarded(async () => (await getDocs(openShiftsQuery(d))).docs.map((shift) => shift.data()));
}

function openShiftsQuery(d: string) {
  return query(
    collection(db, paths.shifts(d)).withConverter(shiftConverter),
    where('status', 'in', [...OPEN_SHIFT_STATUSES]),
    orderBy('createdAt', 'desc'),
    limit(SHIFTS_QUERY_LIMIT),
  );
}

/**
 * `listOpenShifts` kept open (same query, same limit): `onChange` runs with the whole list when
 * it starts and each time a shift enters, changes or leaves it. Cost: see `watchQuery`: up to 50
 * reads (+1 by the rules) when it starts, then one per shift that changes. Stop it when the
 * screen is hidden or leaves.
 */
export function watchOpenShifts(
  d: string,
  onChange: OnAnswer<Shift>,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchQuery(openShiftsQuery(d), onChange, onError);
}

/**
 * One shift kept open: `onChange` runs with it (or null when it does not exist) when it starts and
 * each time it changes. For the driver waiting for the office's answer; stop it as soon as the
 * shift leaves `requested`, when the tab hides or the screen leaves. Cost: 1 read when it starts
 * and 1 per change, plus 1 by the rules of each start.
 */
export function watchShift(
  d: string,
  shiftId: string,
  onChange: (shift: Shift | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return watchDocuments(
    [doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter)],
    ([shift]) => onChange(shift.exists() ? shift.data() : null),
    onError,
  );
}

/**
 * The latest settled shifts (`closed`), the last one back first (index `shifts (status, endedAt
 * desc)`; PLAN §11, 2026-12-16): the office's "Liquidadas". A shift holds no money, so the
 * dispatcher may read the list; the settlement of each (`getSettlement`) stays the owner's.
 * Cost: one read per shift (one when there is none), plus 1 by the rules.
 */
export function listSettledShifts(d: string, pageSize = SETTLED_SHIFTS_LIMIT): Promise<Shift[]> {
  return guarded(async () => {
    const settled = query(
      collection(db, paths.shifts(d)).withConverter(shiftConverter),
      where('status', '==', 'closed' satisfies ShiftStatus),
      orderBy('endedAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(settled)).docs.map((shift) => shift.data());
  });
}

/**
 * The arrival odometer of the last settled shift of a vehicle (`vehicleOdometers/{v}`), or null
 * when none was settled: a new shift of that vehicle cannot leave with less (PLAN 5.1), and the
 * driver's form says which it is. Any active member of the staff. Cost: 1 read, plus 1 by the
 * rules.
 */
export function getVehicleOdometerKm(d: string, vehicleId: string): Promise<number | null> {
  return guarded(async () => {
    const odometer = await getDoc(
      doc(db, paths.vehicleOdometer(d, vehicleId)).withConverter(vehicleOdometerConverter),
    );
    return odometer.exists() ? odometer.data() : null;
  });
}

/**
 * A driver's own shifts, newest first (index `shifts (driverUid, createdAt desc)`; PLAN §11,
 * 2026-10-16: the driver sees its own history). Cost: one read per shift, plus 1 by the rules.
 */
export function listDriverShifts(
  d: string,
  driverUid: string,
  pageSize = SHIFTS_QUERY_LIMIT,
): Promise<Shift[]> {
  return guarded(async () => {
    const own = query(
      collection(db, paths.shifts(d)).withConverter(shiftConverter),
      where('driverUid', '==', driverUid),
      orderBy('createdAt', 'desc'),
      limit(pageSize),
    );
    return (await getDocs(own)).docs.map((shift) => shift.data());
  });
}

// ------------------------------------------------------------------------------------ open ----

export interface ShiftOpeningRequest {
  distributorId: string;
  driverUid: string;
  input: ShiftOpeningInput;
}

/**
 * The driver opens its shift (PLAN 5.1): one transaction reads its member, the control
 * document, its latest shift, the vehicle, its odometer and the helper as they are now, and
 * writes the shift (`requested`), its pointer (one open shift per driver: the rules refuse the
 * pointer while the previous shift is open) and, with a helper, the helper's pointer (one open
 * shift per helper). Returns the id. Throws `InvalidInputError` (the form against the fleet of
 * the moment; `startOdometerKm: notAbove` below the vehicle's last arrival),
 * `ShiftNotOpenedError` (`notDriver`, `readOnly`, `shiftOpen`, `helperBusy`),
 * `PermissionDeniedError` or `OfflineError`. Cost: 6–9 reads and 2–3 writes; the rules add 5–7.
 */
export async function openShift(request: ShiftOpeningRequest): Promise<string> {
  const { distributorId: d, driverUid, input } = request;
  const shiftRef = doc(collection(db, paths.shifts(d)));
  // Another driver's shift is not readable: whether the helper is out is known only when the
  // pointer names one of this driver's own shifts, or none; otherwise the rules decide.
  const helperShift = input.helperId === null ? null : await helperShiftOf(d, input.helperId);
  try {
    await guarded(() =>
      runTransaction(db, async (tx) => {
        const member = await tx.get(
          doc(db, paths.member(d, driverUid)).withConverter(memberConverter),
        );
        if (!member.exists() || !member.data().active) throw new PermissionDeniedError();
        const writable = await isWritableNow(tx, d);
        const previous = await readLatestShift(tx, d, driverUid);
        const refusal = openingRefusal({
          role: member.data().role,
          writable,
          previous,
          helperShift: helperShift?.shift ?? null,
        });
        if (refusal) throw new ShiftNotOpenedError(refusal);
        const prepared = prepareShiftOpening(input, await readFleet(tx, d, input));
        if (!prepared.ok) throw new InvalidInputError(prepared.issues);
        tx.set(shiftRef, {
          driverUid,
          driverName: member.data().displayName,
          status: 'requested',
          ...prepared.value,
          ...EMPTY_UNTIL_DECIDED,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const pointer = { shiftId: shiftRef.id, updatedAt: serverTimestamp() };
        tx.set(doc(db, paths.driverShift(d, driverUid)), pointer);
        if (input.helperId !== null) tx.set(doc(db, paths.helperShift(d, input.helperId)), pointer);
      }),
    );
  } catch (error) {
    // The helper's pointer names a shift this driver cannot read: the rules found it open.
    if (error instanceof PermissionDeniedError && helperShift?.unreadable) {
      throw new ShiftNotOpenedError('helperBusy');
    }
    throw error;
  }
  return shiftRef.id;
}

/** Every field of a new shift that a later step fills (PLAN 5.1–5.5): the rules demand them. */
const EMPTY_UNTIL_DECIDED = {
  approvedLoad: null,
  decidedBy: null,
  decidedAt: null,
  rejectionNote: null,
  currentOrderId: null,
  soldLoad: {},
  lastDeliveredOrderId: null,
  endOdometerKm: null,
  endedBy: null,
  endedAt: null,
} as const;

/**
 * The shift the helper's pointer names: `shift` when there is none or this caller can read it
 * (its own, or the office), `unreadable` when it names another driver's shift.
 */
async function helperShiftOf(
  d: string,
  helperId: string,
): Promise<{ shift: Shift | null; unreadable: boolean }> {
  const shiftId = await guarded(async () => {
    const pointer = await getDoc(
      doc(db, paths.helperShift(d, helperId)).withConverter(shiftPointerConverter),
    );
    return pointer.exists() ? pointer.data() : null;
  });
  if (shiftId === null) return { shift: null, unreadable: false };
  try {
    return { shift: await getShift(d, shiftId), unreadable: false };
  } catch (error) {
    if (error instanceof PermissionDeniedError) return { shift: null, unreadable: true };
    throw error;
  }
}

async function readLatestShift(tx: Transaction, d: string, driverUid: string) {
  const pointer = await tx.get(
    doc(db, paths.driverShift(d, driverUid)).withConverter(shiftPointerConverter),
  );
  const id = pointer.exists() ? pointer.data() : null;
  if (id === null) return null;
  const shift = await tx.get(doc(db, paths.shift(d, id)).withConverter(shiftConverter));
  return shift.exists() ? shift.data() : null;
}

/**
 * The vehicle, the arrival of its last settled shift and the helper the form names, read in the
 * transaction (copies of now).
 */
async function readFleet(tx: Transaction, d: string, input: ShiftOpeningInput): Promise<Fleet> {
  const vehicle = await tx.get(
    doc(db, paths.vehicle(d, input.vehicleId)).withConverter(vehicleConverter),
  );
  const odometer = vehicle.exists()
    ? await tx.get(
        doc(db, paths.vehicleOdometer(d, input.vehicleId)).withConverter(vehicleOdometerConverter),
      )
    : null;
  const helper =
    input.helperId === null
      ? null
      : await tx.get(doc(db, paths.helper(d, input.helperId)).withConverter(helperConverter));
  return {
    vehicles: vehicle.exists() ? [vehicle.data()] : [],
    helpers: helper?.exists() ? [helper.data()] : [],
    lastOdometerKm: odometer?.exists() ? odometer.data() : null,
  };
}

async function isWritableNow(tx: Transaction, d: string): Promise<boolean> {
  const control = await tx.get(
    doc(db, paths.distributorControl(d)).withConverter(controlConverter),
  );
  return control.exists() && isWritable(control.data(), new Date());
}

// -------------------------------------------------------------------------------- decide ----

export interface ShiftApproval {
  distributorId: string;
  shiftId: string;
  actor: ShiftActor;
  /** What the office counted; it may differ from the declared load (glp-domain §2). */
  approvedLoad: Load;
}

/**
 * The owner or the dispatcher approves a departure (PLAN 5.2). One transaction, in the order
 * distributor → shift → stock, checks the shift still waits, that the load fits the copy of
 * the vehicle and that the plant holds it, and writes the shift (`approved`, with the approved
 * load apart from the declared one) and, per product, its stock minus the load with the
 * movement `shiftOut` that tells it. The rules accept none of them without the others.
 * Throws `ShiftDecisionError` (`notRequested` when someone else decided first,
 * `notEnoughPlantStock` with the products, a load issue, `notAllowed`, `readOnly`),
 * `ShiftNotFoundError`, `PermissionDeniedError` or `OfflineError`. Cost: 3 reads + one per
 * product and 1 + 2 per product writes; the rules add 2 + 5 per product. One more attempt when
 * the plant stock moved meanwhile.
 */
export async function approveShift(approval: ShiftApproval): Promise<void> {
  try {
    await attemptApproval(approval);
  } catch (error) {
    // Someone else approved or rejected it first, or another movement of the plant stock
    // committed first: the rules judge against the new values and answer permission-denied.
    if (!(error instanceof PermissionDeniedError)) throw error;
    await requireWaiting(approval.distributorId, approval.shiftId, error);
    await attemptApproval(approval);
  }
}

async function attemptApproval(approval: ShiftApproval): Promise<void> {
  const { distributorId: d, shiftId, actor, approvedLoad } = approval;
  await guarded(() =>
    runTransaction(db, async (tx) => {
      const author = await tx.get(
        doc(db, paths.member(d, actor.uid)).withConverter(memberConverter),
      );
      if (!author.exists() || !author.data().active) throw new PermissionDeniedError();
      // The driver cannot even read the plant stock: refuse before reading it.
      if (!canDecideShifts(author.data().role)) throw new ShiftDecisionError('notAllowed');
      const writable = await isWritableNow(tx, d);
      const shift = await readShift(tx, d, shiftId);
      const stocks = await readPlantStock(tx, d, approvedLoad);
      const plantFull = Object.fromEntries(
        stocks.map(({ productId, stock }) => [productId, stock.full]),
      );
      const role = author.data().role;
      const refusal = approvalRefusal({
        deciderUid: actor.uid,
        role,
        writable,
        shift,
        approvedLoad,
        plantFull,
      });
      if (refusal) throw new ShiftDecisionError(refusal, plantShortfall(approvedLoad, plantFull));
      tx.update(doc(db, paths.shift(d, shiftId)), {
        status: 'approved',
        approvedLoad,
        decidedBy: actor.uid,
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const signer = { uid: actor.uid, name: author.data().displayName };
      for (const { productId, stock } of stocks) {
        writeDeparture(tx, { d, shiftId, productId, stock, author: signer, approvedLoad });
      }
    }),
  );
}

/** The stock of each product of the load, read in the transaction (zero if never moved). */
function readPlantStock(tx: Transaction, d: string, load: Load) {
  return Promise.all(
    loadLines(load).map(async ({ productId }) => {
      const stock = await tx.get(
        doc(db, paths.plantStockOf(d, productId)).withConverter(plantStockConverter),
      );
      return { productId, stock: stock.exists() ? stock.data() : { full: 0, empty: 0 } };
    }),
  );
}

interface Departure {
  d: string;
  shiftId: string;
  productId: string;
  stock: { full: number; empty: number };
  author: { uid: string; name: string };
  approvedLoad: Load;
}

/** One product leaving the plant with the shift: its stock and the `shiftOut` movement. */
function writeDeparture(tx: Transaction, departure: Departure): void {
  const { d, shiftId, productId, stock, author } = departure;
  const quantity = departure.approvedLoad[productId] ?? 0;
  const after = applyStockChange(stock, { fullDelta: -quantity, emptyDelta: 0 });
  const movementId = departureMovementIdOf(shiftId, productId);
  tx.set(doc(db, paths.plantStockOf(d, productId)), {
    ...after,
    lastMovementId: movementId,
    updatedAt: serverTimestamp(),
  });
  tx.set(doc(db, paths.stockMovement(d, movementId)), {
    kind: 'shiftOut',
    productId,
    reason: 'departure',
    note: null,
    shiftId,
    fullDelta: -quantity,
    emptyDelta: 0,
    fullAfter: after.full,
    emptyAfter: after.empty,
    authorUid: author.uid,
    authorName: author.name,
    createdAt: serverTimestamp(),
  });
}

export interface ShiftRejection {
  distributorId: string;
  shiftId: string;
  actor: ShiftActor;
  /** Why the shift does not go out: visible text up to 200 (`prepareRejectionNote`). */
  note: string;
}

/**
 * The owner or the dispatcher rejects a departure with a reason (glp-domain §2); the driver may
 * then open another shift. Throws `InvalidInputError` (the note), `ShiftDecisionError`,
 * `ShiftNotFoundError`, `PermissionDeniedError` or `OfflineError`. Cost: 3 reads and 1 write;
 * the rules add 2.
 */
export async function rejectShift(rejection: ShiftRejection): Promise<void> {
  const { distributorId: d, shiftId, actor } = rejection;
  const note = prepareRejectionNote(rejection.note);
  if (!note.ok) throw new InvalidInputError(note.issues);
  try {
    await guarded(() =>
      runTransaction(db, async (tx) => {
        const author = await tx.get(
          doc(db, paths.member(d, actor.uid)).withConverter(memberConverter),
        );
        if (!author.exists() || !author.data().active) throw new PermissionDeniedError();
        const writable = await isWritableNow(tx, d);
        const shift = await readShift(tx, d, shiftId);
        const refusal = rejectionRefusal({
          deciderUid: actor.uid,
          role: author.data().role,
          writable,
          shift,
        });
        if (refusal) throw new ShiftDecisionError(refusal);
        tx.update(doc(db, paths.shift(d, shiftId)), {
          status: 'rejected',
          rejectionNote: note.value,
          decidedBy: actor.uid,
          decidedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );
  } catch (error) {
    if (!(error instanceof PermissionDeniedError)) throw error;
    await requireWaiting(d, shiftId, error);
    throw error;
  }
}

async function readShift(tx: Transaction, d: string, shiftId: string): Promise<Shift> {
  const shift = await tx.get(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
  if (!shift.exists()) throw new ShiftNotFoundError();
  return shift.data();
}

/** After a refusal: `notRequested` when the shift was decided meanwhile, else the refusal. */
async function requireWaiting(d: string, shiftId: string, refusal: Error): Promise<void> {
  const now = await getShift(d, shiftId).catch(() => null);
  if (now && now.status !== 'requested') throw new ShiftDecisionError('notRequested');
  if (!now) throw refusal;
}
