// PLAN 5.1–5.2 (minimum brought forward on 2026-11-22; glp-domain §2): a driver opens its shift
// with its pointer (one open shift per driver), the owner or the dispatcher approves its
// departure, taking the approved load out of the plant stock in the same request, or rejects it.
// Who reads them, the read-only distributor and the isolation between distributors.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  MAX_LOAD_PRODUCTS,
  MAX_LOAD_UNITS,
  MAX_ODOMETER_KM,
  REJECTION_NOTE_MAX_LENGTH,
  SHIFTS_QUERY_LIMIT,
} from '../../src/domain/shifts/constants';
import {
  createEnv,
  CUSTOMER_UID,
  type Db,
  memberDoc,
  movementPath,
  plantStockDoc,
  plantStockPath,
  seedDoc,
  seedWorld,
  verified,
  without,
  WORLD,
} from './helpers';
import {
  approveShift,
  departureIdOf,
  MOTO_COPY,
  newShift,
  openShift,
  pointerPath,
  seedFleet,
  seedShift,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));
const WAITING = shiftId('Waiting');

beforeAll(async () => {
  env = await createEnv('shifts');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedFleet(env);
});

const driver = () => verified(env, 'driver-a');
/** A shift on the motorcycle alone with one cylinder, the copy changed by `vehicle`. */
const onMoto = (vehicle: Record<string, unknown> = {}) => ({
  vehicle: { ...MOTO_COPY, ...vehicle },
  helper: null,
  declaredLoad: { p00: 1 },
});
const owner = () => verified(env, 'owner-a');

describe('opening a shift (the driver)', () => {
  it('opens it on the truck with its helper, or on the motorcycle alone', async () => {
    await assertSucceeds(openShift(driver()));
    await env.clearFirestore();
    await seedWorld(env);
    await seedFleet(env);
    await assertSucceeds(
      openShift(driver(), {
        shift: newShift('driver-a', { vehicle: MOTO_COPY, helper: null, declaredLoad: { p00: 3 } }),
      }),
    );
  });

  it(`takes ${MAX_LOAD_PRODUCTS} products, ${MAX_LOAD_UNITS} of one, and the odometer at its cap`, async () => {
    const six = Object.fromEntries(
      Array.from({ length: MAX_LOAD_PRODUCTS }, (_, i) => [`p0${i}`, 1]),
    );
    await assertSucceeds(
      openShift(driver(), {
        shift: newShift('driver-a', {
          vehicle: {
            ...MOTO_COPY,
            vehicleId: 'v01',
            kind: 'truck',
            name: 'Camión 1',
            plate: 'ABC-124',
            capacityCylinders: 20,
          },
          declaredLoad: six,
          startOdometerKm: MAX_ODOMETER_KM,
        }),
      }),
    );
  });

  it.each([
    ['without its pointer', { pointer: null }],
    [
      'with a pointer naming another shift',
      { pointer: { shiftId: shiftId('Other'), updatedAt: serverTimestamp() } },
    ],
    ['with a pointer with an old date', { pointer: { shiftId: shiftId('new'), updatedAt: OLD } }],
    [
      'with a pointer with an extra field',
      { pointer: { shiftId: shiftId('new'), updatedAt: serverTimestamp(), x: 1 } },
    ],
    ['under an id that is not automatic', { id: 'my-shift' }],
  ])('refuses it %s', async (_case, opening) => {
    await assertFails(openShift(driver(), opening));
  });

  it.each([
    ['for another driver', { driverUid: 'driver-a2' }],
    ['under another name', { driverName: 'Otro Nombre' }],
    ['already approved', { status: 'approved' }],
    ['with an approved load', { approvedLoad: { p00: 1 } }],
    ['already decided', { decidedBy: 'owner-a' }],
    ['with a decision date', { decidedAt: serverTimestamp() }],
    ['with a rejection note', { rejectionNote: 'No' }],
    ['carrying an order already', { currentOrderId: 'Order000000000000001' }],
    ['with an old date', { createdAt: OLD }],
    ['with an extra field', { paused: false }],
    ['a vehicle copy that lies about the capacity', onMoto({ capacityCylinders: 99 })],
    ['a vehicle copy that lies about the name', onMoto({ name: 'Otra' })],
    ['a vehicle copy with an extra field', onMoto({ active: true })],
    ['a vehicle switched off', onMoto({ vehicleId: 'v02', name: 'Vieja' })],
    ['a vehicle nobody added', onMoto({ vehicleId: 'v09' })],
    ['a vehicle id that is not a slot', onMoto({ vehicleId: 'v00/x' })],
    [
      'a helper on the motorcycle',
      { ...onMoto(), helper: { helperId: 'h00', name: 'P. Ayudante' } },
    ],
    ['a helper switched off', { helper: { helperId: 'h01', name: 'Q. Ayudante' } }],
    ['a helper under another name', { helper: { helperId: 'h00', name: 'Otra' } }],
    ['a helper nobody added', { helper: { helperId: 'h09', name: 'P. Ayudante' } }],
    ['a helper with an extra field', { helper: { helperId: 'h00', name: 'P. Ayudante', x: 1 } }],
    ['an empty load', { declaredLoad: {} }],
    [
      `more than ${MAX_LOAD_PRODUCTS} products`,
      {
        declaredLoad: Object.fromEntries(
          Array.from({ length: MAX_LOAD_PRODUCTS + 1 }, (_, i) => [`p0${i}`, 1]),
        ),
      },
    ],
    ['a product at zero', { declaredLoad: { p00: 0 } }],
    ['a second product at zero', { declaredLoad: { p00: 1, p01: 0 } }],
    [`more than ${MAX_LOAD_UNITS} of a product`, { declaredLoad: { p00: MAX_LOAD_UNITS + 1 } }],
    ['half a cylinder', { declaredLoad: { p00: 1.5 } }],
    ['a key that is not a product slot', { declaredLoad: { x00: 1 } }],
    ['more than the vehicle carries', { declaredLoad: { p00: 15, p01: 6 } }],
    ['a load that is not a map', { declaredLoad: [6] }],
    ['a negative odometer', { startOdometerKm: -1 }],
    ['an odometer past the cap', { startOdometerKm: MAX_ODOMETER_KM + 1 }],
    ['an odometer with decimals', { startOdometerKm: 10.5 }],
  ])('refuses a shift %s', async (_case, change) => {
    await assertFails(openShift(driver(), { shift: newShift('driver-a', change) }));
  });

  it('refuses a shift whose last update is old', async () => {
    await assertFails(openShift(driver(), { shift: newShift('driver-a', { updatedAt: OLD }) }));
  });

  it('refuses a shift without one of its fields', async () => {
    await assertFails(openShift(driver(), { shift: without(newShift('driver-a'), 'helper') }));
  });

  it('refuses the office and a driver of another distributor', async () => {
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-b']) {
      await assertFails(openShift(verified(env, uid), { driverUid: uid, shift: newShift(uid) }));
    }
  });

  it('refuses a read-only distributor (suspended or with its trial over)', async () => {
    for (const [d, uid] of [
      [WORLD.suspended.d, 'driver-suspended'],
      [WORLD.expired.d, 'driver-expired'],
    ] as const) {
      await seedFleet(env, d);
      await assertFails(openShift(verified(env, uid), { d, driverUid: uid, shift: newShift(uid) }));
    }
  });

  it('keeps one open shift per driver: a new one only once the last was rejected', async () => {
    const second = shiftId('Second');
    await seedShift(
      env,
      WAITING,
      storedShift('driver-a', { status: 'requested', approvedLoad: null }),
    );
    await assertFails(openShift(driver(), { id: second }));

    await seedShift(env, WAITING, storedShift('driver-a'));
    await assertFails(openShift(driver(), { id: second }));

    await seedShift(
      env,
      WAITING,
      storedShift('driver-a', { status: 'rejected', approvedLoad: null }),
    );
    await assertSucceeds(openShift(driver(), { id: second }));
  });

  it('refuses a pointer alone, or one naming a shift opened before', async () => {
    await assertFails(
      setDoc(doc(driver(), pointerPath(A, 'driver-a')), {
        shiftId: shiftId('new'),
        updatedAt: serverTimestamp(),
      }),
    );
    await seedDoc(
      env,
      shiftPath(A, WAITING),
      storedShift('driver-a', { status: 'requested', approvedLoad: null }),
    );
    await assertFails(
      setDoc(doc(driver(), pointerPath(A, 'driver-a')), {
        shiftId: WAITING,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuses writing the pointer of another driver along with its own shift', async () => {
    const db = driver();
    const id = shiftId('new');
    const batch = writeBatch(db);
    batch.set(doc(db, shiftPath(A, id)), newShift('driver-a'));
    batch.set(doc(db, pointerPath(A, 'driver-a')), { shiftId: id, updatedAt: serverTimestamp() });
    batch.set(doc(db, pointerPath(A, 'driver-a2')), { shiftId: id, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
  });
});

describe('approving the departure (the office; glp-domain §2, invariants 5 and 6)', () => {
  beforeEach(async () => {
    await seedShift(
      env,
      WAITING,
      storedShift('driver-a', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
  });

  it('lets the owner and the dispatcher approve, with other quantities than declared', async () => {
    await assertSucceeds(approveShift(owner(), { id: WAITING }));
    const another = shiftId('Another');
    await seedShift(
      env,
      another,
      storedShift('driver-a', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
    await seedDoc(env, plantStockPath(A, 'p00'), plantStockDoc());
    await assertSucceeds(
      approveShift(verified(env, 'dispatcher-a'), {
        id: another,
        authorUid: 'dispatcher-a',
        load: { p00: 5 },
      }),
    );
  });

  // The read limit: 2 + 1 per product in the shift's rule (10), and 15 documents in the request.
  it(`approves ${MAX_LOAD_PRODUCTS} products at once`, async () => {
    const before: Record<string, number> = { p00: 40 };
    for (const slot of ['p01', 'p02', 'p03', 'p04', 'p05']) {
      await seedDoc(env, plantStockPath(A, slot), plantStockDoc({ full: 10, empty: 0 }));
      before[slot] = 10;
    }
    const load = Object.fromEntries(Object.keys(before).map((slot) => [slot, 3]));
    await assertSucceeds(approveShift(owner(), { id: WAITING, load, before }));
  });

  it(`refuses ${MAX_LOAD_PRODUCTS} products without the movement of the last one`, async () => {
    const before: Record<string, number> = { p00: 40 };
    for (const slot of ['p01', 'p02', 'p03', 'p04', 'p05']) {
      await seedDoc(env, plantStockPath(A, slot), plantStockDoc({ full: 10, empty: 0 }));
      before[slot] = 10;
    }
    const load = Object.fromEntries(Object.keys(before).map((slot) => [slot, 3]));
    await assertFails(approveShift(owner(), { id: WAITING, load, before, skip: ['p05'] }));
  });

  it.each([
    ['by the driver itself', { authorUid: 'driver-a' }, 'driver-a'],
    ['by a driver of the same distributor', { authorUid: 'driver-a2' }, 'driver-a2'],
    ['by the owner of another distributor', { authorUid: 'owner-b' }, 'owner-b'],
    ['by a customer', { authorUid: CUSTOMER_UID }, CUSTOMER_UID],
  ])('refuses it %s', async (_case, approval, uid) => {
    await assertFails(approveShift(verified(env, uid), { id: WAITING, ...approval }));
  });

  it.each([
    ['without the movement of a product', { skip: ['p01'] }],
    ['without the movement of the first product', { skip: ['p00'] }],
    ['with movements that leave the stock untouched', { keepStock: ['p00', 'p01'] }],
    ['without any movement', { skip: ['p00', 'p01'] }],
    ['moving less than it approves', { moved: { p00: 5 } }],
    ['moving more than it approves', { moved: { p00: 7 } }],
    ['taking more than the plant holds', { load: { p01: 6 } }],
    ['above the capacity of the vehicle copy', { load: { p00: 21 } }],
    ['with an empty load', { load: {} }],
    ['with a product at zero', { load: { p00: 0 } }],
    ['in the name of another', { shift: { decidedBy: 'dispatcher-a' } }],
    ['with an old date', { shift: { decidedAt: OLD } }],
    ['rewriting the declared load', { shift: { declaredLoad: { p00: 6 } } }],
    ['rewriting the vehicle copy', { shift: { vehicle: { ...MOTO_COPY, capacityCylinders: 99 } } }],
    ['giving it an order', { shift: { currentOrderId: 'Order000000000000001' } }],
    ['with a note', { shift: { rejectionNote: 'Nota' } }],
    ['a movement that is not a departure', { movement: { kind: 'adjustment' } }],
    ['a movement with a reason of an adjustment', { movement: { reason: 'count' } }],
    ['a movement with a note', { movement: { note: 'Nota' } }],
    ['a movement of another shift', { movement: { shiftId: shiftId('Other') } }],
    [
      'a movement that also moves empties',
      { load: { p00: 6 }, movement: { emptyDelta: 1, emptyAfter: 13 }, stock: { empty: 13 } },
    ],
    ['a movement by another author', { movement: { authorUid: 'dispatcher-a' } }],
    ['a movement under another name', { movement: { authorName: 'Otro' } }],
    ['a movement with an old date', { movement: { createdAt: OLD } }],
    ['a movement with an extra field', { movement: { extra: true } }],
  ])('refuses it %s', async (_case, approval) => {
    await assertFails(approveShift(owner(), { id: WAITING, ...approval }));
  });

  it('refuses a departure written under another id', async () => {
    const db = owner();
    const batch = writeBatch(db);
    batch.update(doc(db, shiftPath(A, WAITING)), {
      status: 'approved',
      approvedLoad: { p00: 1 },
      decidedBy: 'owner-a',
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const odd = 'Departure00000000001';
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 39,
      empty: 12,
      lastMovementId: odd,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, odd)), {
      kind: 'shiftOut',
      productId: 'p00',
      reason: 'departure',
      note: null,
      shiftId: WAITING,
      fullDelta: -1,
      emptyDelta: 0,
      fullAfter: 39,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: 'A. Persona',
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('refuses another departure of a shift approved before', async () => {
    await seedShift(env, WAITING, storedShift('driver-a'));
    const db = owner();
    const batch = writeBatch(db);
    const id = departureIdOf(WAITING, 'p00');
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 34,
      empty: 12,
      lastMovementId: id,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, id)), {
      kind: 'shiftOut',
      productId: 'p00',
      reason: 'departure',
      note: null,
      shiftId: WAITING,
      fullDelta: -6,
      emptyDelta: 0,
      fullAfter: 34,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: 'A. Persona',
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('approves a shift once: never one approved or rejected', async () => {
    await assertSucceeds(approveShift(owner(), { id: WAITING, load: { p00: 1 } }));
    await assertFails(
      approveShift(owner(), { id: WAITING, load: { p00: 1 }, before: { p00: 39 } }),
    );
    for (const status of ['approved', 'rejected']) {
      const fresh = shiftId(`Fresh${status}`);
      await seedShift(env, fresh, storedShift('driver-a', { status }));
      await assertFails(
        approveShift(owner(), { id: fresh, load: { p00: 1 }, before: { p00: 39 } }),
      );
    }
  });

  it('refuses a read-only distributor', async () => {
    const S = WORLD.suspended.d;
    await seedFleet(env, S);
    await seedShift(
      env,
      WAITING,
      storedShift('driver-suspended', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
      S,
    );
    await assertFails(
      approveShift(verified(env, 'owner-suspended'), {
        d: S,
        id: WAITING,
        authorUid: 'owner-suspended',
      }),
    );
  });

  it('refuses a departure movement rewritten afterwards', async () => {
    await assertSucceeds(approveShift(owner(), { id: WAITING, load: { p00: 1 } }));
    const path = movementPath(A, departureIdOf(WAITING, 'p00'));
    await assertFails(updateDoc(doc(owner(), path), { fullDelta: -2 }));
    await assertFails(deleteDoc(doc(owner(), path)));
  });
});

describe('rejecting it (the office)', () => {
  beforeEach(async () => {
    await seedShift(
      env,
      WAITING,
      storedShift('driver-a', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
  });

  const reject = (db: Db, change: Record<string, unknown> = {}, by = 'owner-a') =>
    updateDoc(doc(db, shiftPath(A, WAITING)), {
      status: 'rejected',
      rejectionNote: 'Falta un balón',
      decidedBy: by,
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...change,
    });

  it('takes a reason of up to the cap, by the owner or the dispatcher', async () => {
    await assertSucceeds(reject(owner(), { rejectionNote: 'a'.repeat(REJECTION_NOTE_MAX_LENGTH) }));
    await seedShift(
      env,
      WAITING,
      storedShift('driver-a', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
    await assertSucceeds(reject(verified(env, 'dispatcher-a'), {}, 'dispatcher-a'));
  });

  it.each([
    ['without a reason', { rejectionNote: null }],
    ['with a blank reason', { rejectionNote: ' ' }],
    [
      `with a reason over ${REJECTION_NOTE_MAX_LENGTH}`,
      { rejectionNote: 'a'.repeat(REJECTION_NOTE_MAX_LENGTH + 1) },
    ],
    ['in the name of another', { decidedBy: 'dispatcher-a' }],
    ['with an old date', { decidedAt: OLD }],
    ['with an approved load', { approvedLoad: { p00: 1 } }],
    ['without moving updatedAt', { updatedAt: OLD }],
  ])('refuses it %s', async (_case, change) => {
    await assertFails(reject(owner(), change));
  });

  it('refuses the driver itself, the office of another distributor and a read-only one', async () => {
    await assertFails(reject(driver(), {}, 'driver-a'));
    await assertFails(reject(verified(env, 'owner-b'), {}, 'owner-b'));
  });

  it('refuses rejecting while read-only', async () => {
    const S = WORLD.suspended.d;
    await seedShift(
      env,
      WAITING,
      storedShift('driver-suspended', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
      S,
    );
    await assertFails(
      updateDoc(doc(verified(env, 'owner-suspended'), shiftPath(S, WAITING)), {
        status: 'rejected',
        rejectionNote: 'Falta un balón',
        decidedBy: 'owner-suspended',
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuses rejecting an approved shift', async () => {
    await seedShift(env, WAITING, storedShift('driver-a'));
    await assertFails(reject(owner()));
  });

  it('nobody deletes a shift', async () => {
    await assertFails(deleteDoc(doc(owner(), shiftPath(A, WAITING))));
    await assertFails(deleteDoc(doc(driver(), shiftPath(A, WAITING))));
  });

  it('the driver cannot rewrite its own shift', async () => {
    await assertFails(
      updateDoc(doc(driver(), shiftPath(A, WAITING)), {
        declaredLoad: { p00: 1 },
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('who reads shifts and pointers', () => {
  beforeEach(async () => {
    await seedShift(env, WAITING, storedShift('driver-a'));
    await seedDoc(
      env,
      `distributors/${A}/members/driver-a2`,
      memberDoc(A, 'driver-a2', 'driver', { createdAt: OLD, updatedAt: OLD }),
    );
  });

  it('the office reads every shift, the driver its own', async () => {
    await assertSucceeds(getDoc(doc(owner(), shiftPath(A, WAITING))));
    await assertSucceeds(getDoc(doc(verified(env, 'dispatcher-a'), shiftPath(A, WAITING))));
    await assertSucceeds(getDoc(doc(driver(), shiftPath(A, WAITING))));
    await assertSucceeds(getDoc(doc(driver(), pointerPath(A, 'driver-a'))));
    await assertSucceeds(getDoc(doc(owner(), pointerPath(A, 'driver-a'))));
  });

  it('refuses another driver, a customer and another distributor', async () => {
    for (const uid of ['driver-a2', CUSTOMER_UID, 'owner-b', 'driver-b']) {
      await assertFails(getDoc(doc(verified(env, uid), shiftPath(A, WAITING))));
      await assertFails(getDoc(doc(verified(env, uid), pointerPath(A, 'driver-a'))));
    }
  });

  it('lists: the office with a limit, the driver only its own', async () => {
    const shifts = (db: Db) => collection(db, shiftPath(A, '').slice(0, -1));
    await assertSucceeds(getDocs(query(shifts(owner()), limit(SHIFTS_QUERY_LIMIT))));
    await assertFails(getDocs(query(shifts(owner()), limit(SHIFTS_QUERY_LIMIT + 1))));
    await assertSucceeds(
      getDocs(query(shifts(driver()), where('driverUid', '==', 'driver-a'), limit(20))),
    );
    await assertFails(getDocs(query(shifts(driver()), limit(20))));
    await assertFails(getDocs(query(shifts(verified(env, 'owner-b')), limit(20))));
  });
});
