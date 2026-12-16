// PLAN 5.5 (user 2026-12-15): the owner settles a shift that came back (closing → closed) in one
// request with its settlement, the return of what came back to the plant stock by movements of
// fixed id, and the odometer of the vehicle. Only the owner, never the driver of the shift; the
// figures, the note on any mismatch, who reads a settlement, read-only, isolation, and the
// conservation of stock from approval to settlement (glp-domain invariant 6).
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
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_EMPTIES_RECEIVED,
  MAX_ODOMETER_KM,
  MAX_SETTLEMENT_CASH_CENTS,
  MAX_SHIFT_KM,
  SETTLEMENT_NOTE_MAX_LENGTH,
  SETTLEMENTS_QUERY_LIMIT,
} from '../../src/domain/shifts/constants';
import {
  createEnv,
  CUSTOMER_UID,
  type Db,
  MEMBER_NAME,
  memberDoc,
  movementPath,
  plantStockPath,
  seedDoc,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  logEntry,
  moveOrder,
  OTHER_DRIVER,
  orderId,
  seedCatalog,
  seedDrivers,
  seedOrder,
  storedOrder,
} from './order-helpers';
import {
  approveShift,
  odometerPath,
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
const B = WORLD.b.d;
const SHIFT = shiftId('Closing');
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));

/** Went out with 6 of p00 and 2 of p01, delivered 4 of p00, came back at 1250 km. */
const closing = (change: Record<string, unknown> = {}) =>
  storedShift('driver-a', {
    status: 'closing',
    soldLoad: { p00: 4 },
    endOdometerKm: 1250,
    endedBy: 'driver-a',
    endedAt: OLD,
    ...change,
  });

interface Line {
  returnedFull: number;
  expectedFull: number;
  fullMismatch: number;
  emptiesReceived: number;
  expectedEmpties: number;
  emptiesMismatch: number;
  [extra: string]: number;
}

/** A line as the domain computes it from what was counted and what was expected. */
const lineOf = (returnedFull: number, expectedFull: number, empties = 0, expectedEmpties = 0) => ({
  returnedFull,
  expectedFull,
  fullMismatch: returnedFull - expectedFull,
  emptiesReceived: empties,
  expectedEmpties,
  emptiesMismatch: empties - expectedEmpties,
});

const BALANCED = { p00: lineOf(2, 2, 4, 4), p01: lineOf(2, 2) };

interface Settling {
  d?: string;
  id?: string;
  by?: string;
  lines?: Record<string, Line>;
  /** Fields of the settlement to change or add. */
  settlement?: Record<string, unknown>;
  /** Fields of the shift's update to change or add. */
  shift?: Record<string, unknown>;
  /** The odometer; `null` leaves it out. */
  odometer?: Record<string, unknown> | null;
  /** The plant stock before, by product: [full, empty]. */
  before?: Record<string, [number, number]>;
  /** Products whose return (movement and stock) is left out. */
  skip?: string[];
  /** Products whose return is written even with nothing back (a movement of zero). */
  force?: string[];
  /** Products whose movement is written without its stock. */
  movementOnly?: string[];
  /** What the stock and the movement of a product really move, when not the line's. */
  moved?: Record<string, [number, number]>;
  /** Odometers of other vehicles written along. */
  alsoOdometers?: string[];
  /** Fields of every return movement to change or add. */
  movement?: Record<string, unknown>;
}

const SEEDED_STOCK: Record<string, [number, number]> = { p00: [40, 12], p01: [5, 0] };

/** The request of the owner settling a shift, as the repository writes it. */
function settle(db: Db, settling: Settling = {}): Promise<void> {
  const d = settling.d ?? A;
  const id = settling.id ?? SHIFT;
  const by = settling.by ?? 'owner-a';
  const lines = settling.lines ?? BALANCED;
  const batch = writeBatch(db);
  batch.set(doc(db, settlementPath(d, id)), {
    driverUid: 'driver-a',
    lines,
    cashReceivedCents: 20800,
    expectedCashCents: 20800,
    cashMismatchCents: 0,
    note: null,
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    declaredEndOdometerKm: 1250,
    endOdometerKm: 1250,
    settledBy: by,
    settledAt: serverTimestamp(),
    ...settling.settlement,
  });
  batch.update(doc(db, shiftPath(d, id)), {
    status: 'closed',
    updatedAt: serverTimestamp(),
    ...settling.shift,
  });
  for (const vehicleId of settling.alsoOdometers ?? []) {
    batch.set(doc(db, odometerPath(d, vehicleId)), {
      km: 1250,
      shiftId: id,
      updatedAt: serverTimestamp(),
    });
  }
  if (settling.odometer !== null) {
    batch.set(doc(db, odometerPath(d, 'v01')), {
      km: 1250,
      shiftId: id,
      updatedAt: serverTimestamp(),
      ...settling.odometer,
    });
  }
  for (const [productId, line] of Object.entries(lines)) {
    const nothingBack = line.returnedFull === 0 && line.emptiesReceived === 0;
    if (nothingBack && !settling.force?.includes(productId)) continue;
    if (settling.skip?.includes(productId)) continue;
    const [full, empty] = (settling.before ?? SEEDED_STOCK)[productId] ?? [0, 0];
    const [fullDelta, emptyDelta] = settling.moved?.[productId] ?? [
      line.returnedFull,
      line.emptiesReceived,
    ];
    const movementId = returnIdOf(id, productId);
    if (!settling.movementOnly?.includes(productId)) {
      batch.set(doc(db, plantStockPath(d, productId)), {
        full: full + fullDelta,
        empty: empty + emptyDelta,
        lastMovementId: movementId,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, movementPath(d, movementId)), {
      kind: 'shiftReturn',
      productId,
      reason: 'settlement',
      note: null,
      shiftId: id,
      fullDelta,
      emptyDelta,
      fullAfter: full + fullDelta,
      emptyAfter: empty + emptyDelta,
      authorUid: by,
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
      ...settling.movement,
    });
  }
  return batch.commit();
}

beforeAll(async () => {
  env = await createEnv('shift-settlement');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedFleet(env);
  await seedShift(env, SHIFT, closing());
});

const as = (uid: string) => verified(env, uid);

describe('settling a shift (only the owner)', () => {
  it('the owner settles it: the shift closes, the stock gets back what came back', async () => {
    await assertSucceeds(settle(as('owner-a')));
    const shift = await getDoc(doc(as('owner-a'), shiftPath(A, SHIFT)));
    expect(shift.data()?.status).toBe('closed');
    const p00 = await getDoc(doc(as('owner-a'), plantStockPath(A, 'p00')));
    expect(p00.data()).toMatchObject({ full: 42, empty: 16 });
    const odometer = await getDoc(doc(as('owner-a'), odometerPath(A, 'v01')));
    expect(odometer.data()).toMatchObject({ km: 1250, shiftId: SHIFT });
  });

  it('refuses the dispatcher, the drivers, a customer and the owner of another distributor', async () => {
    for (const uid of ['dispatcher-a', 'driver-a', OTHER_DRIVER, CUSTOMER_UID, 'owner-b']) {
      await assertFails(settle(as(uid), { by: uid }));
    }
  });

  it('never the driver of the shift, even once it is an owner (glp-domain §6.5)', async () => {
    await seedDoc(env, `distributors/${A}/members/owner-a2`, memberDoc(A, 'owner-a2', 'owner'));
    await seedShift(env, SHIFT, closing({ driverUid: 'owner-a2' }));
    await assertFails(
      settle(as('owner-a2'), { by: 'owner-a2', settlement: { driverUid: 'owner-a2' } }),
    );
    await assertSucceeds(settle(as('owner-a'), { settlement: { driverUid: 'owner-a2' } }));
  });

  it('refuses a session that did not come in through Google', async () => {
    await assertFails(settle(verifiedThrough(env, 'owner-a', 'password')));
  });

  it('refuses a read-only distributor (suspended or with its trial over)', async () => {
    for (const [d, uid] of [
      [WORLD.suspended.d, 'owner-suspended'],
      [WORLD.expired.d, 'owner-expired'],
    ] as const) {
      await seedFleet(env, d);
      await seedShift(env, SHIFT, closing(), d);
      await assertFails(settle(as(uid), { d, by: uid }));
      // Nothing back: no stock to write, the shift's own rule still refuses it.
      const lines = { p00: lineOf(0, 2, 0, 4), p01: lineOf(0, 2) };
      await assertFails(settle(as(uid), { d, by: uid, lines, settlement: { note: 'Nada' } }));
    }
  });

  it('settles only a shift that came back, and only once', async () => {
    for (const status of ['requested', 'approved', 'paused', 'rejected']) {
      await seedShift(env, SHIFT, closing({ status }));
      await assertFails(settle(as('owner-a')));
    }
    await seedShift(env, SHIFT, closing());
    await assertSucceeds(settle(as('owner-a')));
    await assertFails(
      settle(as('owner-a'), {
        before: { p00: [42, 16], p01: [7, 0] },
        odometer: { km: 1250 },
      }),
    );
  });

  it('refuses closing the shift without its settlement, or a settlement alone', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      }),
    );
    const db = as('owner-a');
    const batch = writeBatch(db);
    batch.set(doc(db, settlementPath(A, SHIFT)), {
      driverUid: 'driver-a',
      lines: BALANCED,
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: null,
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1200,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
      settledBy: 'owner-a',
      settledAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('refuses closing the shift over a settlement written before', async () => {
    // A settlement left from an earlier request (a write outside the rules) does not stand for
    // the one this request must write.
    await seedDoc(env, settlementPath(A, SHIFT), {
      driverUid: 'driver-a',
      lines: { p00: lineOf(0, 2, 0, 4), p01: lineOf(0, 2) },
      cashReceivedCents: 0,
      expectedCashCents: 0,
      cashMismatchCents: 0,
      note: 'Nada',
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1200,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
      settledBy: 'owner-a',
      settledAt: OLD,
    });
    const db = as('owner-a');
    const batch = writeBatch(db);
    batch.update(doc(db, shiftPath(A, SHIFT)), { status: 'closed', updatedAt: serverTimestamp() });
    batch.set(doc(db, odometerPath(A, 'v01')), {
      km: 1250,
      shiftId: SHIFT,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('a settlement is never changed or deleted', async () => {
    await assertSucceeds(settle(as('owner-a')));
    const ref = doc(as('owner-a'), settlementPath(A, SHIFT));
    await assertFails(updateDoc(ref, { note: 'Otra cosa' }));
    await assertFails(deleteDoc(ref));
  });
});

describe('the arrival odometer at the settlement (security review, 2026-12-15)', () => {
  /** The owner settles with the arrival odometer corrected to `km`, everywhere it goes. */
  const correctedTo = (km: unknown, settlement: Record<string, unknown> = {}) =>
    settle(as('owner-a'), {
      shift: { endOdometerKm: km },
      settlement: { endOdometerKm: km, ...settlement },
      odometer: { km },
    });

  it('the owner corrects it; the settlement keeps the declared one and the written one', async () => {
    await assertSucceeds(correctedTo(1230));
    const shift = await getDoc(doc(as('owner-a'), shiftPath(A, SHIFT)));
    expect(shift.data()?.endOdometerKm).toBe(1230);
    const settlement = await getDoc(doc(as('owner-a'), settlementPath(A, SHIFT)));
    expect(settlement.data()).toMatchObject({ declaredEndOdometerKm: 1250, endOdometerKm: 1230 });
    const odometer = await getDoc(doc(as('owner-a'), odometerPath(A, 'v01')));
    expect(odometer.data()?.km).toBe(1230);
  });

  it(`from the departure's up to ${MAX_SHIFT_KM} km more, a whole number`, async () => {
    for (const km of [1199, 1230.5, '1230', null, 1200 + MAX_SHIFT_KM + 1, MAX_ODOMETER_KM]) {
      await assertFails(correctedTo(km));
    }
    await assertSucceeds(correctedTo(1200 + MAX_SHIFT_KM));
  });

  it('changes nothing else of the shift', async () => {
    for (const shift of [
      { endedBy: 'owner-a' },
      { endedAt: serverTimestamp() },
      { lastDeliveredOrderId: orderId('other') },
      { decidedBy: 'owner-a2' },
    ]) {
      await assertFails(settle(as('owner-a'), { shift }));
    }
  });

  it('the declared one is the one the shift came back with', async () => {
    await assertFails(settle(as('owner-a'), { settlement: { declaredEndOdometerKm: 1230 } }));
    await assertFails(correctedTo(1230, { declaredEndOdometerKm: 1230 }));
    await assertFails(settle(as('owner-a'), { settlement: { declaredEndOdometerKm: null } }));
  });

  it("the written one is the shift's, in the settlement and on the vehicle", async () => {
    await assertFails(settle(as('owner-a'), { settlement: { endOdometerKm: 1230 } }));
    await assertFails(
      settle(as('owner-a'), { shift: { endOdometerKm: 1230 }, odometer: { km: 1230 } }),
    );
    await assertFails(settle(as('owner-a'), { settlement: { endOdometerKm: null } }));
  });

  it('an arrival too far is settled only once corrected', async () => {
    await seedShift(env, SHIFT, closing({ endOdometerKm: MAX_ODOMETER_KM }));
    const declared = { declaredEndOdometerKm: MAX_ODOMETER_KM };
    await assertFails(
      settle(as('owner-a'), {
        settlement: { ...declared, endOdometerKm: MAX_ODOMETER_KM },
        odometer: { km: MAX_ODOMETER_KM },
      }),
    );
    await assertSucceeds(correctedTo(1250, declared));
  });

  it('the driver of the shift cannot correct it, even as the owner', async () => {
    await seedDoc(env, `distributors/${A}/members/owner-a2`, memberDoc(A, 'owner-a2', 'owner'));
    await seedShift(env, SHIFT, closing({ driverUid: 'owner-a2' }));
    await assertFails(
      settle(as('owner-a2'), {
        by: 'owner-a2',
        shift: { endOdometerKm: 1230 },
        settlement: { driverUid: 'owner-a2', endOdometerKm: 1230 },
        odometer: { km: 1230 },
      }),
    );
  });
});

describe('the departure odometer at the settlement (rules-breaker, 2026-12-16)', () => {
  /** The owner settles with the departure corrected to `start` (and the arrival to `end`). */
  const correctedTo = (start: unknown, end: unknown = 1250, settlement = {}) =>
    settle(as('owner-a'), {
      shift: { startOdometerKm: start, endOdometerKm: end },
      settlement: { startOdometerKm: start, endOdometerKm: end, ...settlement },
      odometer: { km: end },
    });

  it('the owner corrects it; the settlement keeps the declared one and the written one', async () => {
    await assertSucceeds(correctedTo(1210));
    const shift = await getDoc(doc(as('owner-a'), shiftPath(A, SHIFT)));
    expect(shift.data()).toMatchObject({ startOdometerKm: 1210, endOdometerKm: 1250 });
    const settlement = await getDoc(doc(as('owner-a'), settlementPath(A, SHIFT)));
    expect(settlement.data()).toMatchObject({
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1210,
      declaredEndOdometerKm: 1250,
      endOdometerKm: 1250,
    });
  });

  it('a whole number, not below 0 and never above the arrival', async () => {
    for (const start of [1200.5, '1210', null, 1251]) {
      await assertFails(correctedTo(start));
    }
    await assertFails(correctedTo(-5, 100));
    await assertSucceeds(correctedTo(0, 100));
  });

  it(`the corrected pair is at most ${MAX_SHIFT_KM} km apart`, async () => {
    await assertFails(correctedTo(1199, 1199 + MAX_SHIFT_KM + 1));
    // Measured from the corrected departure, not the declared one.
    await assertSucceeds(correctedTo(1100, 1150));
  });

  it("corrected, it is not below the arrival of the vehicle's last settled shift", async () => {
    await seedDoc(env, odometerPath(A, 'v01'), {
      km: 1205,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
    await assertFails(correctedTo(1204));
    await assertSucceeds(correctedTo(1205));
  });

  it('kept as declared, it is not compared again: another shift of the vehicle settled since', async () => {
    await seedDoc(env, odometerPath(A, 'v01'), {
      km: 1205,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
    await assertSucceeds(settle(as('owner-a')));
  });

  it('the declared one is the one the shift was opened with', async () => {
    await assertFails(settle(as('owner-a'), { settlement: { declaredStartOdometerKm: 1210 } }));
    await assertFails(correctedTo(1210, 1250, { declaredStartOdometerKm: 1210 }));
    await assertFails(settle(as('owner-a'), { settlement: { declaredStartOdometerKm: null } }));
  });

  it("the written one is the shift's", async () => {
    await assertFails(settle(as('owner-a'), { settlement: { startOdometerKm: 1210 } }));
    await assertFails(settle(as('owner-a'), { shift: { startOdometerKm: 1210 } }));
    await assertFails(settle(as('owner-a'), { settlement: { startOdometerKm: null } }));
  });

  it('the driver of the shift cannot correct it, even as the owner', async () => {
    await seedDoc(env, `distributors/${A}/members/owner-a2`, memberDoc(A, 'owner-a2', 'owner'));
    await seedShift(env, SHIFT, closing({ driverUid: 'owner-a2' }));
    await assertFails(
      settle(as('owner-a2'), {
        by: 'owner-a2',
        shift: { startOdometerKm: 1210 },
        settlement: { driverUid: 'owner-a2', startOdometerKm: 1210 },
      }),
    );
  });
});

describe('the figures of the settlement', () => {
  it('signed by the caller, now, for the driver of the shift', async () => {
    await assertFails(settle(as('owner-a'), { settlement: { settledBy: 'dispatcher-a' } }));
    await assertFails(settle(as('owner-a'), { settlement: { settledAt: OLD } }));
    await assertFails(settle(as('owner-a'), { settlement: { driverUid: OTHER_DRIVER } }));
    await assertFails(settle(as('owner-a'), { settlement: { driverName: MEMBER_NAME } }));
  });

  it('expects the approved load minus the counter in full cylinders', async () => {
    await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p00: lineOf(2, 3, 4, 4) } }));
    await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p01: lineOf(2, 1) } }));
  });

  it('a note explains a difference, not a wrong expectation', async () => {
    const note = { note: 'Faltan balones' };
    for (const p01 of [lineOf(1, 3), lineOf(1, 1)]) {
      await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p01 }, settlement: note }));
    }
    // The true difference beside a false expectation.
    const lying = { ...lineOf(1, 2), expectedFull: 3 };
    await assertFails(
      settle(as('owner-a'), { lines: { ...BALANCED, p01: lying }, settlement: note }),
    );
    await assertSucceeds(
      settle(as('owner-a'), { lines: { ...BALANCED, p01: lineOf(1, 2) }, settlement: note }),
    );
  });

  it('full cylinders back in whole units, even with a note', async () => {
    const lines = { ...BALANCED, p01: lineOf(1.5, 2) };
    await assertFails(settle(as('owner-a'), { lines, settlement: { note: 'Medio balón' } }));
  });

  it('one line per product that went out, no more and no less', async () => {
    await assertFails(settle(as('owner-a'), { lines: { p00: BALANCED.p00 } }));
    await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p03: lineOf(0, 0) } }));
  });

  it('never more full cylinders back than went out, nor more empties expected than sold', async () => {
    const note = { note: 'Conteo revisado' };
    await assertFails(
      settle(as('owner-a'), { lines: { ...BALANCED, p01: lineOf(3, 2) }, settlement: note }),
    );
    await assertFails(
      settle(as('owner-a'), { lines: { ...BALANCED, p00: lineOf(2, 2, 5, 5) }, settlement: note }),
    );
    await assertFails(
      settle(as('owner-a'), {
        lines: { ...BALANCED, p00: lineOf(2, 2, MAX_EMPTIES_RECEIVED + 1, 4) },
        settlement: note,
      }),
    );
    await assertSucceeds(
      settle(as('owner-a'), {
        lines: { ...BALANCED, p00: lineOf(2, 2, MAX_EMPTIES_RECEIVED, 4) },
        settlement: note,
      }),
    );
  });

  it('whole, non-negative counts', async () => {
    const note = { note: 'Conteo revisado' };
    const bad = [
      { ...BALANCED, p01: lineOf(-1, 2) },
      { ...BALANCED, p01: lineOf(1.5, 2) },
      { ...BALANCED, p00: lineOf(2, 2, -1, 4) },
      { ...BALANCED, p00: lineOf(2, 2, 4, -1) },
    ];
    for (const lines of bad) await assertFails(settle(as('owner-a'), { lines, settlement: note }));
    await assertFails(
      settle(as('owner-a'), {
        settlement: { expectedCashCents: -100, cashMismatchCents: 20900, ...note },
      }),
    );
  });

  it('every difference adds up', async () => {
    const note = 'Faltó un balón';
    const wrong = { ...lineOf(1, 2, 4, 4), fullMismatch: 0 };
    await assertFails(
      settle(as('owner-a'), { lines: { ...BALANCED, p00: wrong }, settlement: { note } }),
    );
    await assertFails(settle(as('owner-a'), { settlement: { cashMismatchCents: 100, note } }));
    await assertFails(
      settle(as('owner-a'), { lines: { ...BALANCED, p00: { ...BALANCED.p00, extra: 1 } } }),
    );
  });

  it(`takes cash in whole cents from 0 to ${MAX_SETTLEMENT_CASH_CENTS}`, async () => {
    const note = 'Diferencia de caja';
    for (const cash of [-1, 100.5, MAX_SETTLEMENT_CASH_CENTS + 1]) {
      await assertFails(
        settle(as('owner-a'), {
          settlement: { cashReceivedCents: cash, cashMismatchCents: cash - 20800, note },
        }),
      );
    }
    await assertSucceeds(
      settle(as('owner-a'), {
        settlement: {
          cashReceivedCents: MAX_SETTLEMENT_CASH_CENTS,
          cashMismatchCents: MAX_SETTLEMENT_CASH_CENTS - 20800,
          note,
        },
      }),
    );
  });

  it(`any mismatch needs a note of up to ${SETTLEMENT_NOTE_MAX_LENGTH} characters`, async () => {
    const short = { cashReceivedCents: 20000, cashMismatchCents: -800 };
    await assertFails(settle(as('owner-a'), { settlement: short }));
    await assertFails(settle(as('owner-a'), { settlement: { ...short, note: '   ' } }));
    await assertFails(
      settle(as('owner-a'), {
        settlement: { ...short, note: 'x'.repeat(SETTLEMENT_NOTE_MAX_LENGTH + 1) },
      }),
    );
    await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p01: lineOf(1, 2) } }));
    await assertFails(settle(as('owner-a'), { lines: { ...BALANCED, p00: lineOf(2, 2, 3, 4) } }));
    await assertSucceeds(
      settle(as('owner-a'), {
        settlement: { ...short, note: 'x'.repeat(SETTLEMENT_NOTE_MAX_LENGTH) },
      }),
    );
  });

  it('a balanced settlement may carry a note too', async () => {
    await assertSucceeds(settle(as('owner-a'), { settlement: { note: 'Todo en orden' } }));
  });
});

describe('what came back goes to the plant (shiftReturn movements)', () => {
  it('refuses a return without its movement and stock', async () => {
    await assertFails(settle(as('owner-a'), { skip: ['p01'] }));
  });

  it('refuses a return of other quantities than the settlement counted', async () => {
    await assertFails(settle(as('owner-a'), { moved: { p01: [1, 0] } }));
    await assertFails(settle(as('owner-a'), { moved: { p00: [2, 3] } }));
  });

  it('refuses a movement that does not say what the settlement counted', async () => {
    await assertFails(settle(as('owner-a'), { movement: { fullDelta: 9 } }));
    await assertFails(settle(as('owner-a'), { movement: { kind: 'adjustment' } }));
    await assertFails(settle(as('owner-a'), { movement: { reason: 'departure' } }));
    await assertFails(settle(as('owner-a'), { movement: { authorName: 'Otro nombre' } }));
    await assertFails(settle(as('owner-a'), { movement: { note: 'Algo' } }));
  });

  it('refuses a movement of nothing, one without its stock, or by another author', async () => {
    const lines = { ...BALANCED, p01: lineOf(0, 2) };
    const note = { note: 'Faltan dos' };
    await assertSucceeds(settle(as('owner-a'), { lines, settlement: note }));
    await env.clearFirestore();
    await seedWorld(env);
    await seedFleet(env);
    await seedShift(env, SHIFT, closing());
    await assertFails(settle(as('owner-a'), { lines, settlement: note, force: ['p01'] }));
    await assertFails(settle(as('owner-a'), { movementOnly: ['p01'] }));
    await assertFails(settle(as('owner-a'), { movement: { authorUid: 'dispatcher-a' } }));
  });

  it('nothing back, no movement: the settlement needs none and takes none', async () => {
    const lines = { p00: lineOf(0, 2, 0, 4), p01: lineOf(0, 2) };
    const note = { note: 'Volvió sin nada' };
    await assertSucceeds(settle(as('owner-a'), { lines, settlement: note }));
  });

  it('refuses a return movement outside a settlement', async () => {
    const db = as('owner-a');
    const movementId = returnIdOf(SHIFT, 'p00');
    const batch = writeBatch(db);
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 41,
      empty: 12,
      lastMovementId: movementId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, movementId)), {
      kind: 'shiftReturn',
      productId: 'p00',
      reason: 'settlement',
      note: null,
      shiftId: SHIFT,
      fullDelta: 1,
      emptyDelta: 0,
      fullAfter: 41,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it(`settles 6 products at once, each returning: the heaviest request`, async () => {
    await seedCatalog(env, A);
    const products = ['p00', 'p01', 'p03', 'p04', 'p05', 'p06'];
    const approved = Object.fromEntries(products.map((p) => [p, 3]));
    await seedShift(env, SHIFT, closing({ approvedLoad: approved, soldLoad: { p00: 1 } }));
    const lines = Object.fromEntries(
      products.map((p) => [p, p === 'p00' ? lineOf(2, 2, 1, 1) : lineOf(3, 3)]),
    );
    await assertSucceeds(settle(as('owner-a'), { lines }));
  });

  it('settles 6 products with a note and both odometers corrected: the heaviest of all', async () => {
    await seedCatalog(env, A);
    await seedDoc(env, odometerPath(A, 'v01'), {
      km: 1100,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
    const products = ['p00', 'p01', 'p03', 'p04', 'p05', 'p06'];
    const approved = Object.fromEntries(products.map((p) => [p, 3]));
    await seedShift(env, SHIFT, closing({ approvedLoad: approved, soldLoad: { p00: 1 } }));
    const lines = Object.fromEntries(
      products.map((p) => [p, p === 'p00' ? lineOf(1, 2, 1, 1) : lineOf(3, 3)]),
    );
    await assertSucceeds(
      settle(as('owner-a'), {
        lines,
        shift: { startOdometerKm: 1150, endOdometerKm: 1240 },
        settlement: {
          startOdometerKm: 1150,
          endOdometerKm: 1240,
          note: 'Falta un balón lleno',
        },
        odometer: { km: 1240 },
      }),
    );
  });
});

describe("the vehicle's odometer in the settlement", () => {
  it('is written with the arrival, never lowered', async () => {
    await assertFails(settle(as('owner-a'), { odometer: null }));
    await assertFails(settle(as('owner-a'), { odometer: { km: 1249 } }));
    await assertFails(settle(as('owner-a'), { odometer: { shiftId: shiftId('Other') } }));
    await assertFails(settle(as('owner-a'), { alsoOdometers: ['v00'] }));
    await seedDoc(env, odometerPath(A, 'v01'), {
      km: 2000,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
    await assertFails(settle(as('owner-a')));
    await assertSucceeds(settle(as('owner-a'), { odometer: { km: 2000 } }));
  });
});

describe('who reads a settlement (glp-domain §6.14)', () => {
  beforeEach(async () => {
    await seedDrivers(env);
    await seedDoc(env, settlementPath(A, SHIFT), {
      driverUid: 'driver-a',
      lines: BALANCED,
      cashReceivedCents: 20800,
      expectedCashCents: 20800,
      cashMismatchCents: 0,
      note: null,
      settledBy: 'owner-a',
      settledAt: OLD,
    });
  });

  it('the owner and the driver of that shift', async () => {
    for (const uid of ['owner-a', 'driver-a']) {
      await assertSucceeds(getDoc(doc(as(uid), settlementPath(A, SHIFT))));
    }
  });

  it('never the dispatcher, another driver, a customer or another distributor', async () => {
    for (const uid of ['dispatcher-a', OTHER_DRIVER, CUSTOMER_UID, 'owner-b', 'driver-b']) {
      await assertFails(getDoc(doc(as(uid), settlementPath(A, SHIFT))));
    }
    await seedDoc(env, settlementPath(B, SHIFT), { driverUid: 'driver-b', settledAt: OLD });
    await assertFails(getDoc(doc(as('owner-a'), settlementPath(B, SHIFT))));
  });

  it('lists: the owner with a limit, a driver only its own', async () => {
    const all = collection(as('owner-a'), `distributors/${A}/shiftSettlements`);
    await assertSucceeds(getDocs(query(all, limit(SETTLEMENTS_QUERY_LIMIT))));
    await assertFails(getDocs(query(all, limit(SETTLEMENTS_QUERY_LIMIT + 1))));
    const mine = collection(as('driver-a'), `distributors/${A}/shiftSettlements`);
    await assertSucceeds(
      getDocs(query(mine, where('driverUid', '==', 'driver-a'), limit(SETTLEMENTS_QUERY_LIMIT))),
    );
    await assertFails(getDocs(query(mine, limit(SETTLEMENTS_QUERY_LIMIT))));
    const theirs = collection(as(OTHER_DRIVER), `distributors/${A}/shiftSettlements`);
    await assertFails(
      getDocs(query(theirs, where('driverUid', '==', 'driver-a'), limit(SETTLEMENTS_QUERY_LIMIT))),
    );
    const office = collection(as('dispatcher-a'), `distributors/${A}/shiftSettlements`);
    await assertFails(getDocs(query(office, limit(SETTLEMENTS_QUERY_LIMIT))));
  });

  it('refuses a session that did not come in through Google', async () => {
    await assertFails(
      getDoc(doc(verifiedThrough(env, 'owner-a', 'password'), settlementPath(A, SHIFT))),
    );
  });
});

describe('stock is conserved from approval to settlement (glp-domain invariant 6)', () => {
  it('plant full cylinders plus the delivered ones stay what they were', async () => {
    await seedCatalog(env, A);
    await seedDrivers(env);
    const id = shiftId('Whole');
    await seedShift(
      env,
      id,
      storedShift('driver-a', {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
    await assertSucceeds(approveShift(as('owner-a'), { id }));

    const order = orderId('whole');
    await seedOrder(env, order, storedOrder('arrived', { shiftId: id }));
    await assertSucceeds(
      moveOrder(as('driver-a'), {
        id: order,
        patch: {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          payment: { method: 'yape', amountCents: 10400 },
        },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: { shiftId: id, soldLoad: { p00: 2 } },
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('driver-a'), shiftPath(A, id)), {
        status: 'closing',
        endOdometerKm: 1300,
        endedBy: 'driver-a',
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      settle(as('owner-a'), {
        id,
        lines: { p00: lineOf(4, 4, 2, 2), p01: lineOf(2, 2) },
        before: { p00: [34, 12], p01: [3, 0] },
        odometer: { km: 1300 },
        settlement: {
          cashReceivedCents: 10400,
          expectedCashCents: 10400,
          declaredEndOdometerKm: 1300,
          endOdometerKm: 1300,
        },
      }),
    );

    const fullOf = async (p: string) =>
      (await getDoc(doc(as('owner-a'), plantStockPath(A, p)))).data()?.full as number;
    const sold = (await getDoc(doc(as('owner-a'), shiftPath(A, id)))).data()?.soldLoad as Line;
    expect((await fullOf('p00')) + (sold.p00 ?? 0)).toBe(40);
    expect((await fullOf('p01')) + (sold.p01 ?? 0)).toBe(5);
  });
});
