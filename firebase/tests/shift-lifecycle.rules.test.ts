// PLAN 5.1, 5.3–5.5 (user 2026-12-15): pausing and resuming a shift, bringing it back with the
// arrival odometer (closing), the delivery counter written by the request that delivers, the
// 30 s between arrived and delivered, the helper's pointer and the vehicle's odometer. Positive
// and negative cases per actor, the read-only distributor and the isolation between distributors.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_ODOMETER_KM,
  MAX_SHIFT_KM,
  PAUSE_TOGGLE_MIN_SECONDS,
} from '../../src/domain/shifts/constants';
import { MIN_SECONDS_BEFORE_DELIVERED } from '../../src/domain/orders/constants';
import {
  createEnv,
  CUSTOMER_UID,
  seedDoc,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  line,
  logEntry,
  entryId,
  entryPath,
  INACTIVE_DRIVER,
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
  helperPointerPath,
  MOTO_COPY,
  newShift,
  odometerPath,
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
const B = WORLD.b.d;
const SHIFT = shiftOf('driver-a');
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));
const PAYMENT = { method: 'yape', amountCents: 10400 };

beforeAll(async () => {
  env = await createEnv('shift-lifecycle');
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

const as = (uid: string) => verified(env, uid);
/** The signature a pause or a resume carries (privacy policy 0.10: who and when). */
const signed = (status: string, uid: string, at: unknown = serverTimestamp()) =>
  status === 'paused' ? { pausedBy: uid, pausedAt: at } : { resumedBy: uid, resumedAt: at };

/** Pausing (`paused`) or resuming (`approved`) the shift, signed by `uid`. */
const setStatus = (uid: string, status: string, id = SHIFT, d = A) =>
  updateDoc(doc(as(uid), shiftPath(d, id)), {
    status,
    ...signed(status, uid),
    updatedAt: serverTimestamp(),
  });

/** The shift of driver-a in A as stored now, read by the owner. */
const storedShiftNow = async () =>
  (await getDoc(doc(as('owner-a'), shiftPath(A, SHIFT)))).data() ?? {};

/** Bringing the shift back with `km` on the odometer, signed by `uid`. */
const bringBack = (uid: string, km: unknown = 1250, change: Record<string, unknown> = {}) =>
  updateDoc(doc(as(uid), shiftPath(A, SHIFT)), {
    status: 'closing',
    endOdometerKm: km,
    endedBy: uid,
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  });

/** The driver marks `id` (arrived) delivered, counting `soldLoad` in its shift. */
const deliver = (
  id: string,
  soldLoad: Record<string, number> = { p00: 2 },
  uid = 'driver-a',
  shiftPatch: Record<string, unknown> = {},
) =>
  moveOrder(as(uid), {
    id,
    patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: PAYMENT },
    entry: logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: uid,
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
    count: { soldLoad, patch: shiftPatch },
  });

describe('pausing and resuming (PLAN 5.3)', () => {
  it('lets the driver of the shift, the owner and the dispatcher pause and resume', async () => {
    for (const uid of ['driver-a', 'owner-a', 'dispatcher-a']) {
      await seedShiftOf(env, 'driver-a');
      await assertSucceeds(setStatus(uid, 'paused'));
      await seedShiftOf(env, 'driver-a', { status: 'paused' });
      await assertSucceeds(setStatus(uid, 'approved'));
    }
  });

  it(`waits ${PAUSE_TOGGLE_MIN_SECONDS} s since the last change of the shift`, async () => {
    const ago = (seconds: number) => Timestamp.fromMillis(Date.now() - seconds * 1000);
    await seedShiftOf(env, 'driver-a', { updatedAt: ago(PAUSE_TOGGLE_MIN_SECONDS - 4) });
    await assertFails(setStatus('driver-a', 'paused'));
    await assertFails(setStatus('owner-a', 'paused'));
    await seedShiftOf(env, 'driver-a', { updatedAt: ago(PAUSE_TOGGLE_MIN_SECONDS + 4) });
    await assertSucceeds(setStatus('driver-a', 'paused'));
    // Just paused: resuming waits too.
    await assertFails(setStatus('driver-a', 'approved'));
    await assertFails(setStatus('dispatcher-a', 'approved'));
  });

  it('refuses another driver, a customer and the office of another distributor', async () => {
    for (const uid of [OTHER_DRIVER, CUSTOMER_UID, 'owner-b', 'dispatcher-b', 'driver-b']) {
      await assertFails(setStatus(uid, 'paused'));
    }
  });

  it('refuses a session that did not come in through Google', async () => {
    const db = verifiedThrough(env, 'driver-a', 'password');
    await assertFails(
      updateDoc(doc(db, shiftPath(A, SHIFT)), {
        status: 'paused',
        ...signed('paused', 'driver-a'),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuses a driver switched off, even on its own shift', async () => {
    const off = shiftOf(INACTIVE_DRIVER);
    await assertFails(setStatus(INACTIVE_DRIVER, 'paused', off));
    await assertSucceeds(setStatus('owner-a', 'paused', off));
  });

  it('pauses only an approved shift and resumes only a paused one', async () => {
    for (const status of ['requested', 'closing', 'closed', 'rejected']) {
      await seedShiftOf(env, 'driver-a', { status });
      await assertFails(setStatus('driver-a', 'paused'));
      await assertFails(setStatus('owner-a', 'approved'));
    }
  });

  it('changes nothing else on the way', async () => {
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        status: 'paused',
        currentOrderId: null,
        soldLoad: { p00: 1 },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        status: 'paused',
        ...signed('paused', 'owner-a'),
        updatedAt: OLD,
      }),
    );
  });

  // Privacy policy 0.10: who paused or resumed it and when (security review, 2026-12-16).
  it('stores who paused and who resumed it, and when', async () => {
    await seedShiftOf(env, 'driver-a');
    await assertSucceeds(setStatus('owner-a', 'paused'));
    const paused = await storedShiftNow();
    expect(paused.pausedBy).toBe('owner-a');
    expect(paused.pausedAt).toBeInstanceOf(Timestamp);
    await seedShiftOf(env, 'driver-a', { status: 'paused', pausedBy: 'owner-a', pausedAt: OLD });
    await assertSucceeds(setStatus('driver-a', 'approved'));
    const resumed = await storedShiftNow();
    expect(resumed).toMatchObject({ pausedBy: 'owner-a', resumedBy: 'driver-a' });
    expect(resumed.resumedAt).toBeInstanceOf(Timestamp);
  });

  it.each(['paused', 'approved'])('refuses a change to %s without its signature', async (to) => {
    await seedShiftOf(env, 'driver-a', { status: to === 'paused' ? 'approved' : 'paused' });
    const change = (patch: Record<string, unknown>) =>
      updateDoc(doc(as('dispatcher-a'), shiftPath(A, SHIFT)), {
        status: to,
        ...patch,
        updatedAt: serverTimestamp(),
      });
    const [byKey, atKey] = to === 'paused' ? ['pausedBy', 'pausedAt'] : ['resumedBy', 'resumedAt'];
    await assertFails(change({}));
    await assertFails(change({ [byKey]: 'dispatcher-a' }));
    await assertFails(change({ [atKey]: serverTimestamp() }));
    // Signed by somebody else, or dated another time.
    await assertFails(change(signed(to, 'owner-a')));
    await assertFails(change(signed(to, 'driver-a')));
    await assertFails(change(signed(to, 'dispatcher-a', OLD)));
    await assertFails(
      change(signed(to, 'dispatcher-a', Timestamp.fromMillis(Date.now() + 60_000))),
    );
    await assertSucceeds(change(signed(to, 'dispatcher-a')));
  });

  it('signs a pause as a pause and a resume as a resume, nothing else', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        status: 'paused',
        ...signed('approved', 'owner-a'),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        status: 'paused',
        ...signed('paused', 'owner-a'),
        ...signed('approved', 'owner-a'),
        updatedAt: serverTimestamp(),
      }),
    );
    await seedShiftOf(env, 'driver-a', { status: 'paused' });
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        status: 'approved',
        ...signed('paused', 'owner-a'),
        updatedAt: serverTimestamp(),
      }),
    );
    // Nor is a signature moved by any other change of the shift.
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        ...signed('approved', 'owner-a'),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuses a read-only distributor (suspended or with its trial over)', async () => {
    for (const [d, uid] of [
      [WORLD.suspended.d, 'driver-suspended'],
      [WORLD.expired.d, 'driver-expired'],
    ] as const) {
      const id = shiftOf(uid);
      await seedShiftOf(env, uid, {}, d);
      await assertFails(setStatus(uid, 'paused', id, d));
      await assertFails(
        setStatus(d === WORLD.suspended.d ? 'owner-suspended' : 'owner-expired', 'paused', id, d),
      );
    }
  });

  it('a paused shift takes no order, from the office or its driver', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'paused' });
    const id = orderId('paused');
    await seedOrder(env, id, storedOrder('pending'));
    for (const [uid, role] of [
      ['owner-a', 'owner'],
      ['driver-a', 'driver'],
    ] as const) {
      await assertFails(
        moveOrder(as(uid), {
          id,
          patch: {
            status: 'assigned',
            driverUid: 'driver-a',
            shiftId: SHIFT,
            assignedAt: serverTimestamp(),
          },
          entry: logEntry({
            from: 'pending',
            to: 'assigned',
            byUid: uid,
            byRole: role,
            driverUid: 'driver-a',
          }),
          shift: SHIFT,
        }),
      );
    }
    await seedShiftOf(env, 'driver-a');
    await assertSucceeds(
      moveOrder(as('owner-a'), {
        id,
        patch: {
          status: 'assigned',
          driverUid: 'driver-a',
          shiftId: SHIFT,
          assignedAt: serverTimestamp(),
        },
        entry: logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'owner-a',
          byRole: 'owner',
          driverUid: 'driver-a',
        }),
        shift: SHIFT,
      }),
    );
  });

  it('a paused driver finishes the order in hand', async () => {
    const id = orderId('inHand');
    await seedOrder(env, id, storedOrder('arrived'));
    await seedShiftOf(env, 'driver-a', { status: 'paused', currentOrderId: id });
    await assertSucceeds(deliver(id));
  });
});

describe('bringing the shift back: closing (PLAN 5.5)', () => {
  it('lets the driver, the owner or the dispatcher bring it back, approved or paused', async () => {
    for (const uid of ['driver-a', 'owner-a', 'dispatcher-a']) {
      await seedShiftOf(env, 'driver-a');
      await assertSucceeds(bringBack(uid));
      await seedShiftOf(env, 'driver-a', { status: 'paused' });
      await assertSucceeds(bringBack(uid, 1200));
    }
  });

  it(`takes the odometer from the departure's up to ${MAX_SHIFT_KM} km more, a whole number`, async () => {
    for (const km of [1199, 1250.5, '1250', null, 1200 + MAX_SHIFT_KM + 1, MAX_ODOMETER_KM]) {
      await assertFails(bringBack('driver-a', km));
    }
    await assertSucceeds(bringBack('driver-a', 1200 + MAX_SHIFT_KM));
  });

  it(`never past ${MAX_ODOMETER_KM}, even within a shift's distance`, async () => {
    await seedShiftOf(env, 'driver-a', { startOdometerKm: MAX_ODOMETER_KM - 10 });
    await assertFails(bringBack('owner-a', MAX_ODOMETER_KM + 1));
    await assertSucceeds(bringBack('owner-a', MAX_ODOMETER_KM));
  });

  it('is signed by the caller, now, and changes nothing else', async () => {
    await assertFails(bringBack('driver-a', 1250, { endedBy: 'owner-a' }));
    await assertFails(bringBack('driver-a', 1250, { endedAt: OLD }));
    await assertFails(bringBack('driver-a', 1250, { currentOrderId: orderId('other') }));
    await assertFails(bringBack('owner-a', 1250, { status: 'closed' }));
  });

  it('waits while the order it named last is with its driver', async () => {
    const id = orderId('carried');
    for (const status of ['assigned', 'onTheWay', 'arrived'] as const) {
      await seedOrder(env, id, storedOrder(status));
      await seedShiftOf(env, 'driver-a', { currentOrderId: id });
      await assertFails(bringBack('driver-a'));
      await assertFails(bringBack('owner-a'));
    }
    await seedOrder(env, id, storedOrder('delivered'));
    await assertSucceeds(bringBack('driver-a'));
  });

  it('refuses another driver, a customer, another distributor and a read-only one', async () => {
    for (const uid of [OTHER_DRIVER, CUSTOMER_UID, 'owner-b', 'driver-b']) {
      await assertFails(bringBack(uid));
    }
    const d = WORLD.suspended.d;
    await seedShiftOf(env, 'driver-suspended', {}, d);
    await assertFails(
      updateDoc(doc(as('driver-suspended'), shiftPath(d, shiftOf('driver-suspended'))), {
        status: 'closing',
        endOdometerKm: 1250,
        endedBy: 'driver-suspended',
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('brings back only a shift that is out', async () => {
    for (const status of ['requested', 'rejected', 'closing', 'closed']) {
      await seedShiftOf(env, 'driver-a', { status });
      await assertFails(bringBack('owner-a'));
    }
  });

  it('a closing shift takes no order, no pause and no delivery', async () => {
    const id = orderId('late');
    await seedOrder(env, id, storedOrder('arrived'));
    await seedShiftOf(env, 'driver-a', { status: 'closing', endOdometerKm: 1250 });
    await assertFails(setStatus('driver-a', 'paused'));
    await assertFails(setStatus('owner-a', 'approved'));
    await assertFails(deliver(id));
  });

  it('nobody but the settlement closes it', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'closing', endOdometerKm: 1250 });
    for (const uid of ['driver-a', 'owner-a', 'dispatcher-a']) {
      await assertFails(setStatus(uid, 'closed'));
    }
  });
});

describe('the delivery counter (PLAN 5.4) and the 30 s before delivered', () => {
  const ARRIVED = orderId('arrived');

  beforeEach(async () => {
    await seedOrder(env, ARRIVED, storedOrder('arrived'));
  });

  it('counts the units of the order in its shift, in the same request', async () => {
    await assertSucceeds(deliver(ARRIVED));
    const shift = await getDoc(doc(as('owner-a'), shiftPath(A, SHIFT)));
    expect(shift.data()?.soldLoad).toEqual({ p00: 2 });
    expect(shift.data()?.lastDeliveredOrderId).toBe(ARRIVED);
  });

  it('refuses a delivery without its count, or with another figure', async () => {
    await assertFails(
      moveOrder(as('driver-a'), {
        id: ARRIVED,
        patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: PAYMENT },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: null,
      }),
    );
    const wrong: Record<string, number>[] = [
      { p00: 1 },
      { p00: 3 },
      { p00: 2, p01: 0 },
      { p01: 2 },
      {},
    ];
    for (const soldLoad of wrong) {
      await assertFails(deliver(ARRIVED, soldLoad));
    }
  });

  it('adds to what was sold before, never past the approved load', async () => {
    await seedShiftOf(env, 'driver-a', { soldLoad: { p00: 3, p01: 1 } });
    await assertFails(deliver(ARRIVED, { p00: 2, p01: 1 }));
    await assertSucceeds(deliver(ARRIVED, { p00: 5, p01: 1 }));

    const full = orderId('full');
    await seedOrder(env, full, storedOrder('arrived'));
    await assertFails(deliver(full, { p00: 7, p01: 1 }));
  });

  it('a shift older than the counter starts it from nothing', async () => {
    const before = storedShift('driver-a');
    delete (before as Record<string, unknown>).soldLoad;
    await seedShift(env, SHIFT, before);
    await assertSucceeds(deliver(ARRIVED));
  });

  it('counts 6 lines, two of them naming the same product', async () => {
    const id = orderId('sixLines');
    const lines = [
      line({ quantity: 1 }),
      line({ productId: 'p01', quantity: 1 }),
      line({ quantity: 1 }),
      line({ productId: 'p01', quantity: 1 }),
      line({ quantity: 1 }),
      line({ quantity: 1 }),
    ];
    await seedOrder(env, id, storedOrder('arrived', { lines }));
    await assertFails(deliver(id, { p00: 4, p01: 1 }));
    await assertFails(deliver(id, { p00: 4, p01: 2, p03: 0 }));
    await assertSucceeds(deliver(id, { p00: 4, p01: 2 }));
  });

  // How the lines of an order may repeat a product: each letter is the product of one line. The
  // 278 patterns there are passed on 2026-12-20; these keep one of each kind.
  const REPEATS = [
    ...['a', 'aa', 'ab', 'aaa', 'aab', 'aba', 'abb', 'abc', 'abab', 'abca', 'abcde', 'abcba'],
    ...['abcdef', 'aabbcc', 'abcabc', 'abcdea', 'abbccb', 'aaaaaa'],
  ];

  it.each(REPEATS)('counts exactly the units of the lines %s', async (letters) => {
    const products = ['p00', 'p01', 'p03', 'p04', 'p05', 'p06'];
    const lines = [...letters].map((letter, index) =>
      line({ productId: products[letter.charCodeAt(0) - 97], quantity: index + 1 }),
    );
    const approvedLoad = Object.fromEntries(products.map((productId) => [productId, 22]));
    // One product had sold before, so the count starts from zero and from something.
    await seedShiftOf(env, 'driver-a', { approvedLoad, soldLoad: { p00: 1 } });
    const id = orderId('repeats');
    await seedOrder(env, id, storedOrder('arrived', { lines }));
    const right: Record<string, number> = { p00: 1 };
    for (const { productId, quantity } of lines) {
      right[String(productId)] = (right[String(productId)] ?? 0) + Number(quantity);
    }
    for (const productId of new Set(lines.map((each) => String(each.productId)))) {
      const units = right[productId] ?? 0;
      await assertFails(deliver(id, { ...right, [productId]: units + 1 }));
      await assertFails(deliver(id, { ...right, [productId]: units - 1 }));
      // One less in the approved load than what this delivery would reach.
      const tight = { ...approvedLoad, [productId]: units - 1 };
      await seedShiftOf(env, 'driver-a', { approvedLoad: tight, soldLoad: { p00: 1 } });
      await assertFails(deliver(id, right));
      await seedShiftOf(env, 'driver-a', { approvedLoad, soldLoad: { p00: 1 } });
    }
    await assertSucceeds(deliver(id, right));
  });

  it('refuses a product that did not leave with the shift', async () => {
    const id = orderId('notLoaded');
    await seedOrder(env, id, storedOrder('arrived', { lines: [line({ productId: 'p03' })] }));
    await assertFails(deliver(id, { p03: 2 }));
  });

  it(`refuses delivering less than ${MIN_SECONDS_BEFORE_DELIVERED} s after arriving`, async () => {
    const soon = orderId('soon');
    const arrivedAt = (secondsAgo: number) => Timestamp.fromMillis(Date.now() - secondsAgo * 1000);
    await seedOrder(env, soon, storedOrder('arrived', { arrivedAt: arrivedAt(5) }));
    await assertFails(deliver(soon));
    const later = orderId('later');
    await seedOrder(
      env,
      later,
      storedOrder('arrived', { arrivedAt: arrivedAt(MIN_SECONDS_BEFORE_DELIVERED + 30) }),
    );
    await assertSucceeds(deliver(later));
  });

  it('counts only in the shift the order belongs to, and only its driver', async () => {
    // A second shift of the same driver, out at the same time (only the rules stand in the way).
    const second = shiftId('Second');
    await seedDoc(env, shiftPath(A, second), storedShift('driver-a'));
    const db = as('driver-a');
    const batch = writeBatch(db);
    batch.update(doc(db, orderPath(A, ARRIVED)), {
      status: 'delivered',
      deliveredAt: serverTimestamp(),
      payment: PAYMENT,
      updatedAt: serverTimestamp(),
      lastEntryId: entryId('twice'),
    });
    batch.set(
      doc(db, entryPath(A, ARRIVED, entryId('twice'))),
      logEntry({
        from: 'arrived',
        to: 'delivered',
        byUid: 'driver-a',
        byRole: 'driver',
        driverUid: 'driver-a',
      }),
    );
    for (const id of [SHIFT, second]) {
      batch.update(doc(db, shiftPath(A, id)), {
        soldLoad: { p00: 2 },
        lastDeliveredOrderId: ARRIVED,
        updatedAt: serverTimestamp(),
      });
    }
    await assertFails(batch.commit());

    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, SHIFT)), {
        soldLoad: { p00: 2 },
        lastDeliveredOrderId: ARRIVED,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('counts nothing else on the way, and never an order delivered before', async () => {
    await assertFails(deliver(ARRIVED, { p00: 2 }, 'driver-a', { status: 'paused' }));
    const before = orderId('before');
    await seedOrder(env, before, storedOrder('delivered'));
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        soldLoad: { p00: 2 },
        lastDeliveredOrderId: before,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('the counter never moves on its own', async () => {
    for (const uid of ['driver-a', 'owner-a', 'dispatcher-a']) {
      await assertFails(
        updateDoc(doc(as(uid), shiftPath(A, SHIFT)), {
          soldLoad: { p00: 0 },
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        updateDoc(doc(as(uid), shiftPath(A, SHIFT)), {
          soldLoad: { p00: 2 },
          lastDeliveredOrderId: ARRIVED,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });
});

describe("the helper's pointer (PLAN 5.1: one open shift per helper)", () => {
  const MINE = shiftId('Mine');

  // driver-a's shift and the helper h00 are free: their last shift is closed.
  beforeEach(async () => {
    await seedShiftOf(env, 'driver-a', { status: 'closed' });
    await seedDoc(env, helperPointerPath(A, 'h00'), { shiftId: SHIFT, updatedAt: OLD });
  });

  it('opening with a helper writes its pointer in the same request', async () => {
    await assertFails(openShift(as('driver-a'), { id: MINE, helperPointer: null }));
    await assertSucceeds(openShift(as('driver-a'), { id: MINE }));
  });

  it('refuses a helper out with another shift until that one is rejected or closed', async () => {
    const busy = shiftId('Busy');
    for (const status of ['requested', 'approved', 'paused', 'closing']) {
      await seedShift(env, busy, storedShift(OTHER_DRIVER, { status }));
      await assertFails(openShift(as('driver-a'), { id: MINE }));
    }
    await seedShift(env, busy, storedShift(OTHER_DRIVER, { status: 'closed' }));
    await assertSucceeds(openShift(as('driver-a'), { id: MINE }));
  });

  it('refuses a pointer alone, one naming another helper, and one of a shift without it', async () => {
    await assertFails(
      setDoc(doc(as('driver-a'), helperPointerPath(A, 'h00')), {
        shiftId: MINE,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      openShift(as('driver-a'), {
        id: MINE,
        helperPointer: { shiftId: shiftId('Else'), updatedAt: serverTimestamp() },
      }),
    );
    await assertFails(
      openShift(as('driver-a'), {
        id: MINE,
        shift: newShift('driver-a', { vehicle: MOTO_COPY, helper: null, declaredLoad: { p00: 1 } }),
        helperPointer: { shiftId: MINE, updatedAt: serverTimestamp() },
      }),
    );
  });

  it('refuses a second pointer for a helper the shift does not take', async () => {
    const db = as('driver-a');
    const batch = writeBatch(db);
    const pointer = { shiftId: MINE, updatedAt: serverTimestamp() };
    batch.set(doc(db, shiftPath(A, MINE)), newShift('driver-a'));
    batch.set(doc(db, pointerPath(A, 'driver-a')), pointer);
    batch.set(doc(db, helperPointerPath(A, 'h00')), pointer);
    batch.set(doc(db, helperPointerPath(A, 'h05')), pointer);
    await assertFails(batch.commit());
  });

  it('refuses a pointer naming a shift opened before', async () => {
    const earlier = shiftId('Earlier');
    await seedDoc(env, shiftPath(A, earlier), storedShift('driver-a'));
    await assertFails(
      setDoc(doc(as('driver-a'), helperPointerPath(A, 'h00')), {
        shiftId: earlier,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('the staff reads it; a customer and another distributor do not', async () => {
    await seedShift(env, shiftId('Read'), storedShift('driver-a'));
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-a', OTHER_DRIVER]) {
      await assertSucceeds(getDoc(doc(as(uid), helperPointerPath(A, 'h00'))));
    }
    for (const uid of [CUSTOMER_UID, 'owner-b', 'driver-b']) {
      await assertFails(getDoc(doc(as(uid), helperPointerPath(A, 'h00'))));
    }
  });
});

describe("the vehicle's odometer (PLAN 5.1)", () => {
  const MINE = shiftId('Mine');

  // driver-a's shift and the helper h00 are free: their last shift is closed.
  beforeEach(async () => {
    await seedShiftOf(env, 'driver-a', { status: 'closed' });
    await seedDoc(env, helperPointerPath(A, 'h00'), { shiftId: SHIFT, updatedAt: OLD });
  });
  const onMoto = (km: number) =>
    newShift('driver-a', {
      vehicle: MOTO_COPY,
      helper: null,
      declaredLoad: { p00: 1 },
      startOdometerKm: km,
    });

  it('a new shift leaves with no less than the last settled arrival of that vehicle', async () => {
    await seedDoc(env, odometerPath(A, 'v00'), {
      km: 5000,
      shiftId: shiftId('Last'),
      updatedAt: OLD,
    });
    await assertFails(openShift(as('driver-a'), { id: MINE, shift: onMoto(4999) }));
    await assertSucceeds(openShift(as('driver-a'), { id: MINE, shift: onMoto(5000) }));
  });

  it('a new shift starts with nothing counted and nothing back', async () => {
    for (const change of [
      { soldLoad: { p00: 1 } },
      { lastDeliveredOrderId: orderId('x') },
      { endOdometerKm: 1300 },
      { endedBy: 'driver-a' },
      { endedAt: OLD },
    ]) {
      await assertFails(
        openShift(as('driver-a'), { id: MINE, shift: { ...onMoto(0), ...change } }),
      );
    }
  });

  it('a vehicle never settled takes any odometer', async () => {
    await assertSucceeds(openShift(as('driver-a'), { id: MINE, shift: onMoto(0) }));
  });

  it('nobody writes it apart from a settlement', async () => {
    // Along with another change of a shift of that vehicle, written now: still refused.
    const out = shiftId('Out');
    const outOnMoto = { vehicle: MOTO_COPY, helper: null, endOdometerKm: 1200 };
    await seedShift(env, out, storedShift(OTHER_DRIVER, outOnMoto));
    const db = as('owner-a');
    const batch = writeBatch(db);
    batch.update(doc(db, shiftPath(A, out)), {
      status: 'paused',
      ...signed('paused', 'owner-a'),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, odometerPath(A, 'v00')), {
      km: 1200,
      shiftId: out,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-a']) {
      await assertFails(
        setDoc(doc(as(uid), odometerPath(A, 'v00')), {
          km: 1,
          shiftId: SHIFT,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });

  it('the staff reads it; a customer and another distributor do not', async () => {
    await seedDoc(env, odometerPath(A, 'v00'), { km: 5000, shiftId: SHIFT, updatedAt: OLD });
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-a']) {
      await assertSucceeds(getDoc(doc(as(uid), odometerPath(A, 'v00'))));
    }
    for (const uid of [CUSTOMER_UID, 'owner-b', 'driver-b']) {
      await assertFails(getDoc(doc(as(uid), odometerPath(A, 'v00'))));
    }
    await seedDoc(env, odometerPath(B, 'v00'), { km: 1, shiftId: SHIFT, updatedAt: OLD });
    await assertFails(getDoc(doc(as('owner-a'), odometerPath(B, 'v00'))));
  });

  it('the office lists them with a limit; a driver reads one at a time (2026-12-16)', async () => {
    await seedDoc(env, odometerPath(A, 'v00'), { km: 5000, shiftId: SHIFT, updatedAt: OLD });
    const all = (uid: string, max: number) =>
      getDocs(query(collection(as(uid), `distributors/${A}/vehicleOdometers`), limit(max)));
    for (const uid of ['owner-a', 'dispatcher-a']) {
      await assertSucceeds(all(uid, 30));
      await assertFails(all(uid, 31));
    }
    for (const uid of ['driver-a', CUSTOMER_UID, 'owner-b']) {
      await assertFails(all(uid, 30));
    }
  });
});
