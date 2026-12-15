// PLAN 4.5 (with the minimum of 5.1–5.2 brought forward on 2026-11-22): a driver accepts a
// pending order, or the office assigns or reassigns it, only to a driver with an approved shift
// of its own in the same distributor, free, and the shift names the order in the same request.
// Two drivers accepting at once: exactly one wins (glp-domain §6.1, the criterion of phase 4).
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
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus } from '../../src/domain/orders/status';
import { createEnv, type Db, seedWorld, verified, WORLD } from './helpers';
import {
  entryId,
  entryPath,
  logEntry,
  moveOrder,
  orderId,
  orderPath,
  OTHER_DRIVER,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';
import { pointerPath, shiftPath } from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const PENDING = orderId('pending');
const NOTE = 'Está más cerca';

beforeAll(async () => {
  env = await createEnv('order-acceptance');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedDrivers(env);
  await seedOrder(env, PENDING, storedOrder('pending'));
});

interface Taking {
  /** Who writes: the driver itself by default. */
  by?: string;
  driverUid?: string;
  /** The shift the order names; the driver's own by default. */
  shift?: string;
  /** The shift written in the batch; the one the order names by default; null for none. */
  writes?: string | null;
  order?: string;
  from?: OrderStatus;
  d?: string;
  patch?: Record<string, unknown>;
  shiftPatch?: Record<string, unknown>;
}

/** The batch of giving the order to a driver: the order, its entry and the shift naming it. */
function take(taking: Taking = {}): Promise<void> {
  const driverUid = taking.driverUid ?? 'driver-a';
  const by = taking.by ?? driverUid;
  const byRole = by.startsWith('driver')
    ? 'driver'
    : by.startsWith('owner')
      ? 'owner'
      : 'dispatcher';
  const from = taking.from ?? 'pending';
  const shift = taking.shift ?? shiftOf(driverUid);
  const writes = taking.writes === undefined ? shift : taking.writes;
  const reassigns = from === 'assigned';
  return moveOrder(verified(env, by), {
    d: taking.d,
    id: taking.order ?? PENDING,
    patch: {
      status: 'assigned',
      driverUid,
      shiftId: shift,
      assignedAt: serverTimestamp(),
      ...taking.patch,
    },
    entry: logEntry({
      from,
      to: 'assigned',
      byUid: by,
      byRole,
      driverUid,
      previousDriverUid: reassigns ? 'driver-a' : null,
      note: reassigns ? NOTE : null,
    }),
    ...(writes === null ? {} : { shift: writes }),
    shiftPatch: taking.shiftPatch,
  });
}

describe('a driver accepts a pending order (PLAN 4.5)', () => {
  it('with its approved shift, which names the order in the same request', async () => {
    await assertSucceeds(take());
  });

  it('refuses it without writing the shift, or writing it without naming the order', async () => {
    await assertFails(take({ writes: null }));
    await assertFails(take({ shiftPatch: { currentOrderId: orderId('other') } }));
    await assertFails(take({ shiftPatch: { updatedAt: new Date('2026-01-01T00:00:00Z') } }));
  });

  it("refuses it on another driver's shift", async () => {
    await assertFails(take({ shift: shiftOf(OTHER_DRIVER) }));
  });

  it.each(['requested', 'rejected', 'paused', 'closed'])(
    'refuses it while its shift is %s',
    async (status) => {
      await seedShiftOf(env, 'driver-a', { status });
      await assertFails(take());
    },
  );

  it('refuses it without a shift', async () => {
    await assertFails(take({ shift: orderId('noShift') }));
  });

  it.each([
    ['assigned', true],
    ['onTheWay', true],
    ['arrived', true],
    ['delivered', false],
    ['cancelled', false],
  ] as const)('with its last order %s, it is busy: %s', async (status, busy) => {
    const last = orderId('last');
    await seedOrder(env, last, storedOrder(status, { driverUid: 'driver-a' }));
    await seedShiftOf(env, 'driver-a', { currentOrderId: last });
    await (busy ? assertFails(take()) : assertSucceeds(take()));
  });

  it('is free again once its last order went back to pending or to another driver', async () => {
    const last = orderId('last');
    await seedOrder(env, last, storedOrder('pending'));
    await seedShiftOf(env, 'driver-a', { currentOrderId: last });
    await assertSucceeds(take());

    const next = orderId('next');
    await seedOrder(env, next, storedOrder('pending'));
    await seedOrder(env, last, storedOrder('assigned', { driverUid: OTHER_DRIVER }));
    await seedShiftOf(env, 'driver-a', { currentOrderId: last });
    await assertSucceeds(take({ order: next }));
  });

  it('refuses it for another driver, or naming a dispatcher', async () => {
    await assertFails(take({ by: 'driver-a', driverUid: OTHER_DRIVER }));
    await assertFails(take({ by: 'dispatcher-a', driverUid: 'dispatcher-a' }));
  });

  it('refuses a driver switched off, even with its shift', async () => {
    await assertFails(take({ driverUid: 'driver-a-off' }));
  });

  it('refuses taking it without writing the shift even when the shift already named it', async () => {
    await seedShiftOf(env, 'driver-a', { currentOrderId: PENDING });
    await assertFails(take({ writes: null }));
  });

  it('refuses two orders in one request', async () => {
    const second = orderId('second');
    await seedOrder(env, second, storedOrder('pending'));
    const db = verified(env, 'driver-a');
    const shift = shiftOf('driver-a');
    const batch = writeBatch(db);
    for (const id of [PENDING, second]) {
      const entry = entryId(`Two${id.slice(3, 9)}`);
      batch.update(doc(db, orderPath(A, id)), {
        status: 'assigned',
        driverUid: 'driver-a',
        shiftId: shift,
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastEntryId: entry,
      });
      batch.set(
        doc(db, entryPath(A, id, entry)),
        logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
      );
    }
    batch.update(doc(db, shiftPath(A, shift)), {
      currentOrderId: second,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('refuses a driver taking an order another driver carries', async () => {
    const carried = orderId('carried');
    await seedOrder(env, carried, storedOrder('assigned'));
    await assertFails(
      take({ by: OTHER_DRIVER, driverUid: OTHER_DRIVER, order: carried, from: 'assigned' }),
    );
  });

  it('refuses a new order that already names a shift', async () => {
    await assertFails(
      placeOrder(verified(env, 'owner-a'), {
        id: orderId('newOne'),
        order: phoneOrder('owner-a', { shiftId: shiftOf('driver-a') }),
      }),
    );
  });

  it('refuses an order that is no longer pending', async () => {
    await seedOrder(env, PENDING, storedOrder('assigned', { driverUid: OTHER_DRIVER }));
    await assertFails(take());
  });

  it('refuses the driver of another distributor with its own shift there', async () => {
    await seedShiftOf(env, 'driver-b', {}, WORLD.b.d);
    await assertFails(take({ driverUid: 'driver-b' }));
  });

  it('refuses a read-only distributor', async () => {
    const S = WORLD.suspended.d;
    await seedCatalog(env, S);
    await seedOrder(env, PENDING, storedOrder('pending'), S);
    await seedShiftOf(env, 'driver-suspended', {}, S);
    await assertFails(take({ d: S, driverUid: 'driver-suspended' }));
  });

  it('refuses an order without its shift id, or keeping it after taking the driver off', async () => {
    await assertFails(take({ patch: { shiftId: null } }));
    const carried = orderId('carried');
    await seedOrder(env, carried, storedOrder('assigned'));
    await assertFails(
      moveOrder(verified(env, 'owner-a'), {
        id: carried,
        patch: { status: 'pending', driverUid: null, assignedAt: null },
        entry: logEntry({
          from: 'assigned',
          to: 'pending',
          byUid: 'owner-a',
          byRole: 'owner',
          previousDriverUid: 'driver-a',
          note: NOTE,
        }),
      }),
    );
  });
});

describe('the shift names an order only while it is given to it', () => {
  const nameOrder = (db: Db, currentOrderId: string, change: Record<string, unknown> = {}) =>
    updateDoc(doc(db, shiftPath(A, shiftOf('driver-a'))), {
      currentOrderId,
      updatedAt: serverTimestamp(),
      ...change,
    });

  it('refuses naming an order alone, or one of another driver', async () => {
    await assertFails(nameOrder(verified(env, 'driver-a'), PENDING));
    const before = orderId('before');
    await seedOrder(env, before, storedOrder('assigned'));
    await assertFails(nameOrder(verified(env, 'driver-a'), before));
    const other = orderId('other');
    await seedOrder(env, other, storedOrder('assigned', { driverUid: OTHER_DRIVER }));
    await assertFails(nameOrder(verified(env, 'owner-a'), other));
  });

  it('refuses another driver, and anything else changing with it', async () => {
    await assertFails(
      take({ by: OTHER_DRIVER, driverUid: OTHER_DRIVER, writes: shiftOf('driver-a') }),
    );
    await assertFails(take({ shiftPatch: { approvedLoad: { p00: 99 } } }));
  });
});

describe('the office assigns or reassigns (closes risk 4 of PLAN 4.3)', () => {
  it('to a driver on its approved shift, free', async () => {
    await assertSucceeds(take({ by: 'owner-a' }));
    const carried = orderId('carried');
    await seedOrder(env, carried, storedOrder('assigned'));
    await assertSucceeds(
      take({ by: 'dispatcher-a', order: carried, from: 'assigned', driverUid: OTHER_DRIVER }),
    );
  });

  it('refuses a driver whose shift waits, or who carries an order', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'requested', approvedLoad: null });
    await assertFails(take({ by: 'owner-a' }));
    const last = orderId('last');
    await seedOrder(env, last, storedOrder('arrived', { driverUid: OTHER_DRIVER }));
    await seedShiftOf(env, OTHER_DRIVER, { currentOrderId: last });
    await assertFails(take({ by: 'owner-a', driverUid: OTHER_DRIVER }));
  });

  it('frees the first driver when it reassigns: that driver may take another order', async () => {
    const carried = orderId('carried');
    await seedOrder(env, carried, storedOrder('assigned'));
    await seedShiftOf(env, 'driver-a', { currentOrderId: carried });
    await assertFails(take());
    await assertSucceeds(
      take({ by: 'owner-a', order: carried, from: 'assigned', driverUid: OTHER_DRIVER }),
    );
    await assertSucceeds(take());
  });
});

describe('a driver reads the pending orders only while its shift is approved', () => {
  const pending = (db: Db) =>
    getDocs(
      query(
        collection(db, `distributors/${A}/orders`),
        where('status', '==', 'pending'),
        limit(20),
      ),
    );

  it('with its approved shift', async () => {
    await assertSucceeds(pending(verified(env, 'driver-a')));
    await assertSucceeds(getDoc(doc(verified(env, 'driver-a'), orderPath(A, PENDING))));
    // Not its log: a note may name the customer (user 2026-11-22; order-contacts.rules.test.ts).
    await assertFails(
      getDoc(doc(verified(env, 'driver-a'), entryPath(A, PENDING, entryId('seeded')))),
    );
  });

  it('not while its shift waits, without one, nor without the filter', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'requested', approvedLoad: null });
    await assertFails(pending(verified(env, 'driver-a')));
    await assertFails(getDoc(doc(verified(env, 'driver-a'), orderPath(A, PENDING))));
    await env.withSecurityRulesDisabled((context) =>
      deleteDoc(doc(context.firestore(), pointerPath(A, OTHER_DRIVER))),
    );
    await assertFails(pending(verified(env, OTHER_DRIVER)));
    await assertFails(
      getDocs(query(collection(verified(env, 'driver-a2'), `distributors/${A}/orders`), limit(20))),
    );
  });

  it('nor an assigned order of another driver, a driver switched off, B or another customer', async () => {
    const other = orderId('other');
    await seedOrder(env, other, storedOrder('assigned', { driverUid: OTHER_DRIVER }));
    await assertFails(getDoc(doc(verified(env, 'driver-a'), orderPath(A, other))));
    await assertFails(getDoc(doc(verified(env, 'driver-a-off'), orderPath(A, PENDING))));
    await seedShiftOf(env, 'driver-b', {}, WORLD.b.d);
    await assertFails(getDoc(doc(verified(env, 'driver-b'), orderPath(A, PENDING))));
    await assertFails(getDoc(doc(verified(env, 'customer-2'), orderPath(A, PENDING))));
  });
});

/** What the repository's transaction does, with the rules' own client of each driver. */
function acceptInTransaction(uid: string, order: string = PENDING): Promise<void> {
  const db = verified(env, uid);
  const shift = shiftOf(uid);
  return runTransaction(db, async (tx) => {
    const shiftRef = doc(db, shiftPath(A, shift));
    await tx.get(shiftRef);
    const orderRef = doc(db, orderPath(A, order));
    const stored = await tx.get(orderRef);
    if (stored.data()?.status !== 'pending') throw new Error('already taken');
    const entry = entryId(`${uid.replace(/\W/g, '').slice(-3)}${order.slice(3, 9)}`);
    tx.update(orderRef, {
      status: 'assigned',
      driverUid: uid,
      shiftId: shift,
      assignedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastEntryId: entry,
    });
    tx.set(
      doc(db, entryPath(A, order, entry)),
      logEntry({ from: 'pending', to: 'assigned', byUid: uid, byRole: 'driver', driverUid: uid }),
    );
    tx.update(shiftRef, { currentOrderId: order, updatedAt: serverTimestamp() });
  });
}

describe('at the same time (glp-domain §6.1)', () => {
  it('two drivers accepting the same order: exactly one wins', async () => {
    const outcomes = await Promise.allSettled([
      acceptInTransaction('driver-a'),
      acceptInTransaction(OTHER_DRIVER),
    ]);

    const won = outcomes.flatMap((outcome, index) =>
      outcome.status === 'fulfilled' ? [['driver-a', OTHER_DRIVER][index]] : [],
    );
    expect(won).toHaveLength(1);
    const winner = won[0] ?? '';
    const loser = winner === 'driver-a' ? OTHER_DRIVER : 'driver-a';
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const order = (await getDoc(doc(db, orderPath(A, PENDING)))).data();
      expect(order).toMatchObject({
        status: 'assigned',
        driverUid: winner,
        shiftId: shiftOf(winner),
      });
      const lost = (await getDoc(doc(db, shiftPath(A, shiftOf(loser))))).data();
      expect(lost?.currentOrderId).toBeNull();
    });
  });

  it('one driver accepting two orders at once: it takes only one', async () => {
    const second = orderId('second');
    await seedOrder(env, second, storedOrder('pending'));

    const outcomes = await Promise.allSettled([
      acceptInTransaction('driver-a', PENDING),
      acceptInTransaction('driver-a', second),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const statuses = await Promise.all(
        [PENDING, second].map(
          async (id) => (await getDoc(doc(db, orderPath(A, id)))).data()?.status,
        ),
      );
      expect(statuses.sort()).toEqual(['assigned', 'pending']);
    });
  });
});
