// Attacks on phase 5 (PLAN 5.1, 5.3–5.5; §11 2026-12-15): the delivery counter, the 30 s before
// delivered, pausing, bringing a shift back, the owner's settlement, the helper and vehicle
// pointers, the Yape/Plin number, read-only and sessions that did not come in through Google.
// The client here is a modified one calling the SDK; every refusal starts from a state where the
// legitimate request passes, so it cannot come from a broken setup.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_ODOMETER_KM, MAX_SHIFT_KM } from '../../src/domain/shifts/constants';
import {
  createEnv,
  type Db,
  MEMBER_NAME,
  movementPath,
  plantStockPath,
  seedDoc,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  entryId,
  entryPath,
  logEntry,
  moveOrder,
  OTHER_DRIVER,
  orderId,
  orderPath,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  approveShift,
  MOTO_COPY,
  newShift,
  odometerPath,
  openShift,
  returnIdOf,
  seedFleet,
  seedShift,
  settlementPath,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const SHIFT = shiftOf('driver-a');
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));
const PAYMENT = { method: 'yape', amountCents: 10400 };
const as = (uid: string) => verified(env, uid);

beforeAll(async () => {
  env = await createEnv('phase5-attacks');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedFleet(env);
  await seedCatalog(env, A);
  await seedDrivers(env);
});

/** The order's half of a delivery by driver-a: its patch and its log entry. */
function deliverInto(db: Db, batch: ReturnType<typeof writeBatch>, id: string): void {
  const entry = entryId(`${id.slice(3, 9)}d`);
  batch.update(doc(db, orderPath(A, id)), {
    status: 'delivered',
    deliveredAt: serverTimestamp(),
    payment: PAYMENT,
    updatedAt: serverTimestamp(),
    lastEntryId: entry,
  });
  batch.set(
    doc(db, entryPath(A, id, entry)),
    logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: 'driver-a',
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
  );
}

describe('the delivery counter', () => {
  const FIRST = orderId('first');
  const SECOND = orderId('second');

  beforeEach(async () => {
    await seedOrder(env, FIRST, storedOrder('arrived'));
    await seedOrder(env, SECOND, storedOrder('arrived'));
  });

  it('two deliveries in one request, the shift written twice, count only once: refused', async () => {
    const db = as('driver-a');
    const batch = writeBatch(db);
    deliverInto(db, batch, FIRST);
    deliverInto(db, batch, SECOND);
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      soldLoad: { p00: 2 },
      lastDeliveredOrderId: FIRST,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      soldLoad: { p00: 2 },
      lastDeliveredOrderId: SECOND,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it.each([
    ['two writes of the total', [{ soldLoad: { p00: 2 } }, { soldLoad: { p00: 4 } }]],
    ['two increments', [{ 'soldLoad.p00': increment(2) }, { 'soldLoad.p00': increment(2) }]],
  ])('one delivery counted twice in one request is refused: %s', async (_name, counts) => {
    // Room for both counts: only the rule of one count per delivery can refuse the second.
    await seedShiftOf(env, 'driver-a', { approvedLoad: { p00: 9 }, soldLoad: {} });
    const db = as('driver-a');
    const deliverCounting = (patches: Record<string, unknown>[]) => {
      const batch = writeBatch(db);
      deliverInto(db, batch, FIRST);
      for (const patch of patches) {
        batch.update(doc(db, shiftPath(A, SHIFT)), {
          ...patch,
          lastDeliveredOrderId: FIRST,
          updatedAt: serverTimestamp(),
        });
      }
      return batch.commit();
    };
    await assertFails(deliverCounting(counts));
    await assertSucceeds(deliverCounting(counts.slice(0, 1)));
  });

  it('a delivery and the shift brought back in one request: refused while the order is in hand', async () => {
    await seedShiftOf(env, 'driver-a', { currentOrderId: FIRST });
    const db = as('driver-a');
    const batch = writeBatch(db);
    deliverInto(db, batch, FIRST);
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      soldLoad: { p00: 2 },
      lastDeliveredOrderId: FIRST,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      status: 'closing',
      endOdometerKm: 1250,
      endedBy: 'driver-a',
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('an order of the shift carried by another driver is not counted by either', async () => {
    const theirs = orderId('theirs');
    await seedOrder(env, theirs, storedOrder('arrived', { driverUid: OTHER_DRIVER }));
    for (const uid of ['driver-a', OTHER_DRIVER]) {
      await assertFails(
        moveOrder(as(uid), {
          id: theirs,
          patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: PAYMENT },
          entry: logEntry({
            from: 'arrived',
            to: 'delivered',
            byUid: uid,
            byRole: 'driver',
            driverUid: OTHER_DRIVER,
          }),
        }),
      );
    }
  });

  it('the 30 s cannot be shortened: arrivedAt only ever takes the time of the request', async () => {
    const onTheWay = orderId('onTheWay');
    await seedOrder(env, onTheWay, storedOrder('onTheWay'));
    await assertFails(
      moveOrder(as('driver-a'), {
        id: onTheWay,
        patch: { status: 'arrived', arrivedAt: OLD },
        entry: logEntry({
          from: 'onTheWay',
          to: 'arrived',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
      }),
    );
    // Nor with the delivery itself, rewriting when it arrived.
    const now = orderId('now');
    await seedOrder(env, now, storedOrder('arrived', { arrivedAt: Timestamp.now() }));
    await assertFails(
      moveOrder(as('driver-a'), {
        id: now,
        patch: {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          payment: PAYMENT,
          arrivedAt: OLD,
        },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
      }),
    );
    // The office cannot move arrivedAt either, with or without a change of status.
    await assertFails(
      updateDoc(doc(as('owner-a'), orderPath(A, now)), {
        arrivedAt: OLD,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('a paused shift is not resumed in the request that takes an order', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'paused' });
    const pending = orderId('pending');
    await seedOrder(env, pending, storedOrder('pending'));
    const db = as('driver-a');
    const batch = writeBatch(db);
    const entry = entryId('takeIt');
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      status: 'approved',
      resumedBy: 'driver-a',
      resumedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      currentOrderId: pending,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, orderPath(A, pending)), {
      status: 'assigned',
      driverUid: 'driver-a',
      shiftId: SHIFT,
      assignedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastEntryId: entry,
    });
    batch.set(
      doc(db, entryPath(A, pending, entry)),
      logEntry({
        from: 'pending',
        to: 'assigned',
        byUid: 'driver-a',
        byRole: 'driver',
        driverUid: 'driver-a',
      }),
    );
    await assertFails(batch.commit());
  });
});

describe('collection-group reads of phase 5', () => {
  it('no list across distributors of shifts, settlements or pointers, even for an owner', async () => {
    for (const group of ['shifts', 'shiftSettlements', 'helperShifts', 'vehicleOdometers']) {
      for (const uid of ['owner-a', 'driver-a']) {
        await assertFails(getDocs(query(collectionGroup(as(uid), group), limit(10))));
        await assertFails(
          getDocs(query(collectionGroup(as(uid), group), where('driverUid', '==', uid), limit(10))),
        );
      }
    }
  });
});

describe('the departure odometer (security review follow-up)', () => {
  const MINE = shiftId('Poison');
  const onMoto = (km: number) =>
    newShift('driver-a', {
      vehicle: MOTO_COPY,
      helper: null,
      declaredLoad: { p00: 1 },
      startOdometerKm: km,
    });

  interface Odometers {
    /** Declared at the departure and at the arrival (as the shift holds them). */
    declared: number;
    /** What the settlement keeps; the departure stays the declared one unless `start` says. */
    end: number;
    start?: number;
  }

  /** The owner settles MINE (1 of p00 out, nothing sold, 1 back) with these odometers. */
  function settleMine(db: Db, { declared, end: km, start = declared }: Odometers): Promise<void> {
    const batch = writeBatch(db);
    batch.set(doc(db, settlementPath(A, MINE)), {
      driverUid: 'driver-a',
      lines: {
        p00: {
          returnedFull: 1,
          expectedFull: 1,
          fullMismatch: 0,
          emptiesReceived: 0,
          expectedEmpties: 0,
          emptiesMismatch: 0,
        },
      },
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: null,
      declaredStartOdometerKm: declared,
      startOdometerKm: start,
      declaredEndOdometerKm: declared,
      endOdometerKm: km,
      settledBy: 'owner-a',
      settledAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(A, MINE)), {
      status: 'closed',
      ...(start === declared ? {} : { startOdometerKm: start }),
      endOdometerKm: km,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, odometerPath(A, 'v00')), {
      km,
      shiftId: MINE,
      updatedAt: serverTimestamp(),
    });
    const movementId = returnIdOf(MINE, 'p00');
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 40,
      empty: 12,
      lastMovementId: movementId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, movementId)), {
      kind: 'shiftReturn',
      productId: 'p00',
      reason: 'settlement',
      note: null,
      shiftId: MINE,
      fullDelta: 1,
      emptyDelta: 0,
      fullAfter: 40,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    return batch.commit();
  }

  beforeEach(async () => {
    await seedShiftOf(env, 'driver-a', { status: 'closed' });
  });

  /** driver-a leaves on v00 declaring `km`, the dispatcher approves, it comes back at `km`. */
  async function outAndBack(km: number): Promise<void> {
    await assertSucceeds(openShift(as('driver-a'), { id: MINE, shift: onMoto(km) }));
    await assertSucceeds(
      approveShift(as('dispatcher-a'), { id: MINE, load: { p00: 1 }, authorUid: 'dispatcher-a' }),
    );
    await assertSucceeds(
      updateDoc(doc(as('driver-a'), shiftPath(A, MINE)), {
        status: 'closing',
        endOdometerKm: km,
        endedBy: 'driver-a',
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  }

  const POISONED = MAX_ODOMETER_KM - MAX_SHIFT_KM;

  // Was an open hole (rules-breaker, 2026-12-15): a false departure on a vehicle never settled
  // (or any jump over its last arrival) that the office approved reached vehicleOdometers for
  // good, because nobody could correct the departure. Fixed on 2026-12-16 (PLAN §11): the owner
  // corrects it at the settlement, with the arrival.
  it('the owner can bring a false departure odometer back to the real one', async () => {
    await outAndBack(POISONED);
    await assertSucceeds(settleMine(as('owner-a'), { declared: POISONED, start: 1200, end: 1250 }));
    const odometer = await getDoc(doc(as('owner-a'), odometerPath(A, 'v00')));
    expect(odometer.data()?.km).toBe(1250);
    await assertSucceeds(openShift(as('driver-a'), { id: shiftId('Next'), shift: onMoto(1300) }));
  });

  it('without the correction, the arrival still cannot go below the false departure', async () => {
    await outAndBack(POISONED);
    await assertFails(settleMine(as('owner-a'), { declared: POISONED, end: 1250 }));
    await assertFails(settleMine(as('owner-a'), { declared: POISONED, start: 1300, end: 1250 }));
  });
});

describe('read-only distributors (suspended): reads stay, no write of phase 5 passes', () => {
  const S = WORLD.suspended.d;
  const BACK = shiftId('ReadOnly');

  beforeEach(async () => {
    await seedFleet(env, S);
    await seedShift(
      env,
      BACK,
      storedShift('driver-suspended', {
        status: 'closing',
        vehicle: MOTO_COPY,
        helper: null,
        approvedLoad: { p00: 1 },
        declaredLoad: { p00: 1 },
        endOdometerKm: 1250,
        endedBy: 'driver-suspended',
        endedAt: OLD,
      }),
      S,
    );
    await seedDoc(env, odometerPath(S, 'v00'), {
      km: 1100,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
  });

  it('the driver still reads its shift and the odometer of the vehicle', async () => {
    const driver = as('driver-suspended');
    await assertSucceeds(getDoc(doc(driver, shiftPath(S, BACK))));
    await assertSucceeds(getDoc(doc(driver, odometerPath(S, 'v00'))));
  });

  /** The owner settles BACK correcting its departure (one cylinder missing, with a note). */
  function settleBack(db: Db): Promise<void> {
    const batch = writeBatch(db);
    batch.set(doc(db, settlementPath(S, BACK)), {
      driverUid: 'driver-suspended',
      lines: {
        p00: {
          returnedFull: 0,
          expectedFull: 1,
          fullMismatch: -1,
          emptiesReceived: 0,
          expectedEmpties: 0,
          emptiesMismatch: 0,
        },
      },
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: 'Un balón no volvió',
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1150,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
      settledBy: 'owner-suspended',
      settledAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(S, BACK)), {
      status: 'closed',
      startOdometerKm: 1150,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, odometerPath(S, 'v00')), {
      km: 1250,
      shiftId: BACK,
      updatedAt: serverTimestamp(),
    });
    return batch.commit();
  }

  it('the owner cannot settle it, not even to correct a false departure', async () => {
    await assertFails(settleBack(as('owner-suspended')));
    // The same request passes once the distributor is active again.
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), `distributors/${S}/private/control`), {
        status: 'active',
      }),
    );
    await assertSucceeds(settleBack(as('owner-suspended')));
  });
});

describe('who reads a settlement', () => {
  it('only a Google session of the owner or its driver, never the office or another driver', async () => {
    await seedShift(env, shiftId('Read'), storedShift('driver-a', { status: 'closed' }));
    await seedDoc(env, settlementPath(A, shiftId('Read')), {
      driverUid: 'driver-a',
      lines: {},
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: null,
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1200,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
      settledBy: 'owner-a',
      settledAt: OLD,
    });
    await assertSucceeds(getDoc(doc(as('owner-a'), settlementPath(A, shiftId('Read')))));
    for (const provider of ['password', 'anonymous', 'custom']) {
      const db = verifiedThrough(env, 'owner-a', provider);
      await assertFails(getDoc(doc(db, settlementPath(A, shiftId('Read')))));
    }
    for (const uid of ['dispatcher-a', OTHER_DRIVER, 'owner-b', 'driver-b']) {
      await assertFails(getDoc(doc(as(uid), settlementPath(A, shiftId('Read')))));
    }
  });
});

describe('stock moved twice', () => {
  const SETTLED = shiftId('Settled');

  it('a departure or a return already written cannot be named again by the stock', async () => {
    await seedShift(env, SETTLED, storedShift(OTHER_DRIVER, { status: 'closed' }));
    for (const [movementId, fullDelta] of [
      [`${SETTLED}-out-p00`, -6],
      [returnIdOf(SETTLED, 'p00'), 2],
    ] as const) {
      await seedDoc(env, movementPath(A, movementId), {
        kind: fullDelta < 0 ? 'shiftOut' : 'shiftReturn',
        productId: 'p00',
        reason: fullDelta < 0 ? 'departure' : 'settlement',
        note: null,
        shiftId: SETTLED,
        fullDelta,
        emptyDelta: 0,
        fullAfter: 40 + fullDelta,
        emptyAfter: 12,
        authorUid: 'owner-a',
        authorName: MEMBER_NAME,
        createdAt: OLD,
      });
      for (const uid of ['owner-a', 'dispatcher-a']) {
        await assertFails(
          updateDoc(doc(as(uid), plantStockPath(A, 'p00')), {
            full: 40 + fullDelta,
            empty: 12,
            lastMovementId: movementId,
            updatedAt: serverTimestamp(),
          }),
        );
      }
    }
  });
});

describe('the counter only grows by the order delivered', () => {
  it('a delivery cannot drop what was counted of another product', async () => {
    const id = orderId('drop');
    await seedOrder(env, id, storedOrder('arrived'));
    await seedShiftOf(env, 'driver-a', { soldLoad: { p00: 1, p01: 2 } });
    await assertFails(
      moveOrder(as('driver-a'), {
        id,
        patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: PAYMENT },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: { soldLoad: { p00: 3 } },
      }),
    );
    await assertSucceeds(
      moveOrder(as('driver-a'), {
        id,
        patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: PAYMENT },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: { soldLoad: { p00: 3, p01: 2 } },
      }),
    );
  });
});

describe('isolation of phase 5 between distributors', () => {
  it('the owner of A neither settles, pauses nor brings back a shift of B', async () => {
    const theirs = shiftOf('driver-b');
    await seedShiftOf(env, 'driver-b', {}, WORLD.b.d);
    const B = WORLD.b.d;
    const owner = as('owner-a');
    await assertFails(
      updateDoc(doc(owner, shiftPath(B, theirs)), {
        status: 'paused',
        pausedBy: 'owner-a',
        pausedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(owner, shiftPath(B, theirs)), {
        status: 'closing',
        endOdometerKm: 1250,
        endedBy: 'owner-a',
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await seedShiftOf(env, 'driver-b', { status: 'closing', endOdometerKm: 1250 }, B);
    const batch = writeBatch(owner);
    batch.set(doc(owner, settlementPath(B, theirs)), {
      driverUid: 'driver-b',
      lines: {},
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: 'Sin nada',
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1200,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
      settledBy: 'owner-a',
      settledAt: serverTimestamp(),
    });
    batch.update(doc(owner, shiftPath(B, theirs)), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(owner, odometerPath(B, 'v01')), {
      km: 1250,
      shiftId: theirs,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
    await assertFails(getDoc(doc(owner, shiftPath(B, theirs))));
  });
});
