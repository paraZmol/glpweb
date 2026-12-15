// Shared data of the shift rules tests (PLAN 5.1–5.2, minimum brought forward on 2026-11-22):
// shifts, the pointer of each driver and the departures they write, as the repository writes
// them. Invented names and plates: the repo is public.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import {
  type Db,
  helperDoc,
  helperPath,
  MEMBER_NAME,
  movementPath,
  plantStockDoc,
  plantStockPath,
  seedDoc,
  vehicleDoc,
  vehiclePath,
  WORLD,
} from './helpers';

const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));

/** An id with the shape of an automatic one, readable in a failure. */
export const shiftId = (label: string) => `Shift${label}`.padEnd(20, '0').slice(0, 20);

export const shiftPath = (d: string, id: string) => `distributors/${d}/shifts/${id}`;
export const pointerPath = (d: string, uid: string) => `distributors/${d}/driverShifts/${uid}`;
export const helperPointerPath = (d: string, helperId: string) =>
  `distributors/${d}/helperShifts/${helperId}`;
export const odometerPath = (d: string, vehicleId: string) =>
  `distributors/${d}/vehicleOdometers/${vehicleId}`;
export const settlementPath = (d: string, id: string) => `distributors/${d}/shiftSettlements/${id}`;
export const returnIdOf = (shift: string, productId: string) => `${shift}-in-${productId}`;
export const departureIdOf = (shift: string, productId: string) => `${shift}-out-${productId}`;

/** The copy of the truck `v01` of `seedFleet`. */
export const TRUCK_COPY = {
  vehicleId: 'v01',
  kind: 'truck',
  name: 'Camión 1',
  plate: 'ABC-124',
  capacityCylinders: 20,
};

/** The copy of the motorcycle `v00` of `seedFleet`. */
export const MOTO_COPY = {
  vehicleId: 'v00',
  kind: 'motorcycle',
  name: 'Moto roja',
  plate: 'ABC-123',
  capacityCylinders: 3,
};

/**
 * In `d`: a motorcycle (v00, 3), a truck (v01, 20), a vehicle switched off (v02), an active
 * helper (h00), one switched off (h01), and the plant stock of p00 (40 full) and p01 (5 full).
 */
export async function seedFleet(env: RulesTestEnvironment, d: string = WORLD.a.d): Promise<void> {
  const stamps = { createdAt: PAST, updatedAt: PAST };
  await seedDoc(env, vehiclePath(d, 'v00'), vehicleDoc(stamps));
  await seedDoc(
    env,
    vehiclePath(d, 'v01'),
    vehicleDoc({
      ...stamps,
      kind: 'truck',
      name: 'Camión 1',
      plate: 'ABC-124',
      capacityCylinders: 20,
    }),
  );
  await seedDoc(
    env,
    vehiclePath(d, 'v02'),
    vehicleDoc({ ...stamps, name: 'Vieja', active: false }),
  );
  await seedDoc(env, helperPath(d, 'h00'), helperDoc(stamps));
  await seedDoc(
    env,
    helperPath(d, 'h01'),
    helperDoc({ ...stamps, name: 'Q. Ayudante', active: false }),
  );
  await seedDoc(env, plantStockPath(d, 'p00'), plantStockDoc());
  await seedDoc(env, plantStockPath(d, 'p01'), plantStockDoc({ full: 5, empty: 0 }));
}

/** A shift as the driver opens it (requested), on the truck with its helper. */
export function newShift(driverUid: string, change: Record<string, unknown> = {}) {
  return {
    driverUid,
    driverName: MEMBER_NAME,
    status: 'requested',
    vehicle: TRUCK_COPY,
    helper: { helperId: 'h00', name: 'P. Ayudante' },
    declaredLoad: { p00: 6, p01: 2 },
    approvedLoad: null,
    startOdometerKm: 1200,
    decidedBy: null,
    decidedAt: null,
    rejectionNote: null,
    currentOrderId: null,
    soldLoad: {},
    lastDeliveredOrderId: null,
    endOdometerKm: null,
    endedBy: null,
    endedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

/** A shift written long ago, approved by default with what was declared. */
export function storedShift(driverUid: string, change: Record<string, unknown> = {}) {
  return newShift(driverUid, {
    status: 'approved',
    approvedLoad: { p00: 6, p01: 2 },
    decidedBy: 'owner-a',
    decidedAt: PAST,
    createdAt: PAST,
    updatedAt: PAST,
    ...change,
  });
}

/** Seeds a shift with the rules off, and the pointers of its driver and helper naming it. */
export async function seedShift(
  env: RulesTestEnvironment,
  id: string,
  data: Record<string, unknown>,
  d: string = WORLD.a.d,
): Promise<void> {
  await seedDoc(env, shiftPath(d, id), data);
  await seedDoc(env, pointerPath(d, String(data.driverUid)), { shiftId: id, updatedAt: PAST });
  const helper = data.helper as { helperId?: unknown } | null | undefined;
  if (typeof helper?.helperId === 'string')
    await seedDoc(env, helperPointerPath(d, helper.helperId), { shiftId: id, updatedAt: PAST });
}

export interface Opening {
  d?: string;
  id?: string;
  driverUid?: string;
  shift?: Record<string, unknown>;
  /** The pointer; `null` leaves it out. Defaults to naming the shift. */
  pointer?: Record<string, unknown> | null;
  /**
   * The helper's pointer; `null` leaves it out. Defaults to naming the shift when the shift
   * names a helper.
   */
  helperPointer?: Record<string, unknown> | null;
}

/** The batch of a driver opening its shift: the shift and its pointer. */
export function openShift(db: Db, opening: Opening = {}): Promise<void> {
  const d = opening.d ?? WORLD.a.d;
  const id = opening.id ?? shiftId('new');
  const driverUid = opening.driverUid ?? 'driver-a';
  const shift = opening.shift ?? newShift(driverUid);
  const batch = writeBatch(db);
  batch.set(doc(db, shiftPath(d, id)), shift);
  if (opening.pointer !== null) {
    batch.set(
      doc(db, pointerPath(d, driverUid)),
      opening.pointer ?? { shiftId: id, updatedAt: serverTimestamp() },
    );
  }
  const helper = shift.helper as { helperId?: unknown } | null | undefined;
  if (
    opening.helperPointer !== null &&
    (opening.helperPointer || typeof helper?.helperId === 'string')
  ) {
    batch.set(
      doc(db, helperPointerPath(d, String(helper?.helperId ?? 'h00'))),
      opening.helperPointer ?? { shiftId: id, updatedAt: serverTimestamp() },
    );
  }
  return batch.commit();
}

export interface Approval {
  d?: string;
  id: string;
  /** What the office counted. */
  load?: Record<string, number>;
  /** Full cylinders at the plant before, by product (the seeded stock by default). */
  before?: Record<string, number>;
  /** Fields of the shift to change or add. */
  shift?: Record<string, unknown>;
  /** Fields of every movement to change or add. */
  movement?: Record<string, unknown>;
  /** Products whose movement and stock are left out of the batch. */
  skip?: string[];
  /** Products whose movement is written but whose stock is left untouched. */
  keepStock?: string[];
  /** Fields of every stock write to change or add. */
  stock?: Record<string, unknown>;
  /** Cylinders the stock and the movement of a product really move, when not the load's. */
  moved?: Record<string, number>;
  authorUid?: string;
}

const SEEDED_FULL: Record<string, number> = { p00: 40, p01: 5 };

/**
 * The batch of the office approving a departure (PLAN 5.2): the shift, and for each product of
 * the approved load its movement and its stock, as the repository writes them.
 */
export function approveShift(db: Db, approval: Approval): Promise<void> {
  const d = approval.d ?? WORLD.a.d;
  const load = approval.load ?? { p00: 6, p01: 2 };
  const authorUid = approval.authorUid ?? 'owner-a';
  const batch = writeBatch(db);
  batch.update(doc(db, shiftPath(d, approval.id)), {
    status: 'approved',
    approvedLoad: load,
    decidedBy: authorUid,
    decidedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...approval.shift,
  });
  for (const [productId, counted] of Object.entries(load)) {
    if (approval.skip?.includes(productId)) continue;
    const quantity = approval.moved?.[productId] ?? counted;
    const movementId = departureIdOf(approval.id, productId);
    const full = (approval.before ?? SEEDED_FULL)[productId] ?? 0;
    const empty = productId === 'p00' ? 12 : 0;
    if (!approval.keepStock?.includes(productId))
      batch.set(doc(db, plantStockPath(d, productId)), {
        full: full - quantity,
        empty,
        lastMovementId: movementId,
        updatedAt: serverTimestamp(),
        ...approval.stock,
      });
    batch.set(doc(db, movementPath(d, movementId)), {
      kind: 'shiftOut',
      productId,
      reason: 'departure',
      note: null,
      shiftId: approval.id,
      fullDelta: -quantity,
      emptyDelta: 0,
      fullAfter: full - quantity,
      emptyAfter: empty,
      authorUid,
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
      ...approval.movement,
    });
  }
  return batch.commit();
}
