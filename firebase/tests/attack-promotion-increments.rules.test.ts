// Attacks on soldUnits moved by increment() (ddfbc06, PLAN §11 2026-12-17): the app now raises a
// promotion with increment(units) when an order takes it and lowers it with increment(-units)
// when the order is cancelled; the rules did not change. A modified client sends here what it
// likes, through the SDK or straight to the REST API (raw-commit.ts), alone or many at once.
// Invariants of glp-domain: 12 (one promotion per line, the total is exactly the lines) and 15
// (soldUnits never passes totalUnits, not even with two orders for the last unit at once).
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEnv,
  CUSTOMER_UID,
  daysFromNow,
  type Db,
  productPath,
  promotionDoc,
  promotionPath,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  WORLD,
} from './helpers';
import {
  autoId,
  contactPath,
  entryPath,
  line,
  livePath,
  logEntry,
  newContact,
  newOrder,
  orderPath,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { Add, Double, encode, NOW, rawCommit, type RawWrite, tokenOf } from './raw-commit';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const HOUR_MS = 3_600_000;
const hoursFromNow = (hours: number) => Timestamp.fromMillis(Date.now() + hours * HOUR_MS);
const as = (uid: string): Db => verified(env, uid);
const commit = (uid: string, writes: RawWrite[]) => rawCommit(env.projectId, uid, writes);

/** `quantity` units of p00 at the S/ 48.00 of `promotionDoc` (list S/ 52.00), under o00. */
const promoted = (quantity: number, change: Record<string, unknown> = {}) =>
  line({
    quantity,
    unitPriceCents: 4800,
    discountCents: 400 * quantity,
    promotionId: 'o00',
    promotionTitle: 'Precio especial',
    ...change,
  });

const customer = (n: number) => `incr-customer-${String(n).padStart(2, '0')}`;
const idOf = (label: string, n = 0) => autoId(`${label}${String(n).padStart(2, '0')}`);
const everyone = (count: number) => Array.from({ length: count }, (_, n) => n);

beforeAll(async () => {
  env = await createEnv('attack-promotion-increments');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  for (const d of [A, B]) {
    await seedCatalog(env, d);
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), productPath(d, 'p00')), {
        promotedUntil: daysFromNow(30),
      }),
    );
  }
  for (const n of everyone(12)) await seedProfile(env, customer(n));
});

/** A promotion of `d` live since an hour ago, the rules off. */
function seedPromotion(change: Record<string, unknown> = {}, d = A, slot = 'o00') {
  const before = hoursFromNow(-1);
  return seedDoc(
    env,
    promotionPath(d, slot),
    promotionDoc({ startsAt: before, createdAt: before, updatedAt: before, ...change }),
  );
}

async function promotion(d = A, slot = 'o00'): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore(), promotionPath(d, slot)))).data();
  });
  return data;
}

const soldUnits = async (d = A, slot = 'o00') => (await promotion(d, slot))?.soldUnits;

/** The writes that create an app order of `uid` with `lines`, without touching any promotion. */
function placing(uid: string, id: string, lines: Record<string, unknown>[]): RawWrite[] {
  const entry = autoId(`E${id.slice(0, 10)}`);
  return [
    {
      path: orderPath(A, id),
      fields: {
        ...newOrder(uid, { lines }),
        createdAt: NOW,
        updatedAt: NOW,
        lastEntryId: entry,
      },
    },
    { path: contactPath(A, id), fields: newContact(uid, { createdAt: NOW }) },
    { path: entryPath(A, id, entry), fields: logEntry({ at: NOW, byUid: uid }) },
    { path: livePath(A, uid), fields: { orderId: id, updatedAt: NOW } },
  ];
}

const take = (id: string, count: unknown, more: Record<string, unknown> = {}, d = A) => ({
  path: promotionPath(d, 'o00'),
  fields: { soldUnits: count, lastOrderId: id, ...more },
});

/** A pending order of `uid` that took `units` of o00 half an hour ago, the rules off. */
function seedTaken(
  id: string,
  uid: string,
  units: number,
  status: 'pending' | 'cancelled' = 'pending',
) {
  const lines = [promoted(units)];
  return seedOrder(
    env,
    id,
    storedOrder(status, {
      customerUid: uid,
      createdBy: uid,
      lines,
      totalCents: 4800 * units,
      createdAt: hoursFromNow(-0.5),
    }),
  );
}

/** The writes of `uid` cancelling `id` (pending), without giving anything back. */
function cancelling(uid: string, id: string, byRole = 'customer'): RawWrite[] {
  const entry = autoId(`X${id.slice(0, 10)}`);
  const reason = byRole === 'customer' ? 'customerRequest' : 'duplicate';
  return [
    {
      path: orderPath(A, id),
      fields: {
        status: 'cancelled',
        cancelledAt: NOW,
        cancellation: { reason },
        updatedAt: NOW,
        lastEntryId: entry,
      },
    },
    {
      path: entryPath(A, id, entry),
      fields: logEntry({ at: NOW, from: 'pending', to: 'cancelled', byUid: uid, byRole, reason }),
    },
  ];
}

const back = (id: string, count: unknown, d = A, slot = 'o00'): RawWrite => ({
  path: promotionPath(d, slot),
  fields: { soldUnits: count, lastCancelledOrderId: id },
});

// --------------------------------------------------------------------------------------------
describe('1. the last units, many at once (invariant 15)', () => {
  it('two customers for the last unit at the same moment: exactly one gets it', async () => {
    await seedPromotion({ totalUnits: 1, soldUnits: 0 });
    const results = await Promise.all(
      [0, 1].map((n) =>
        commit(customer(n), [
          ...placing(customer(n), idOf('Last', n), [promoted(1)]),
          take(idOf('Last', n), new Add(1)),
        ]),
      ),
    );
    expect(results.sort()).toEqual([200, 403]);
    expect(await soldUnits()).toBe(1);
  });

  it('ten blind raw commits (no reads, no transaction) for one unit left: one passes', async () => {
    await seedPromotion({ totalUnits: 5, soldUnits: 4 });
    const results = await Promise.all(
      everyone(10).map((n) =>
        commit(customer(n), [
          ...placing(customer(n), idOf('Blind', n), [promoted(1)]),
          take(idOf('Blind', n), new Add(1)),
        ]),
      ),
    );
    expect(results.filter((status) => status === 200)).toHaveLength(1);
    expect(await soldUnits()).toBe(5);
  });

  it('two units asked when one is left are refused, also through a transaction that retries', async () => {
    await seedPromotion({ totalUnits: 5, soldUnits: 4 });
    const uid = customer(0);
    const db = as(uid);
    const id = idOf('Two');
    const entry = idOf('EntTwo');
    await assertFails(
      runTransaction(db, async (tx) => {
        await tx.get(doc(db, promotionPath(A, 'o00')));
        tx.set(doc(db, orderPath(A, id)), {
          lastEntryId: entry,
          ...newOrder(uid, { lines: [promoted(2)] }),
        });
        tx.set(doc(db, contactPath(A, id)), newContact(uid));
        tx.set(doc(db, entryPath(A, id, entry)), logEntry({ byUid: uid }));
        tx.update(doc(db, promotionPath(A, 'o00')), { soldUnits: increment(2), lastOrderId: id });
        tx.set(doc(db, livePath(A, uid)), { orderId: id, updatedAt: serverTimestamp() });
      }),
    );
    expect(await soldUnits()).toBe(4);
  });

  it('orders and cancellations mixed at once never leave the count off the live orders', async () => {
    // Six orders already took one unit each (soldUnits 6 of a cap of 6); they cancel while six
    // others try to take units: at the end soldUnits is exactly the units of live orders.
    await seedPromotion({ totalUnits: 6, soldUnits: 6 });
    for (const n of everyone(6)) await seedTaken(idOf('Old', n), customer(n), 1);
    const cancels = everyone(6).map((n) =>
      commit(customer(n), [
        ...cancelling(customer(n), idOf('Old', n)),
        back(idOf('Old', n), new Add(-1)),
      ]),
    );
    const takes = everyone(6).map((k) => {
      const n = k + 6;
      return commit(customer(n), [
        ...placing(customer(n), idOf('New', n), [promoted(1)]),
        take(idOf('New', n), new Add(1)),
      ]);
    });
    const cancelled = await Promise.all(cancels);
    const taken = await Promise.all(takes);
    expect(cancelled).toEqual([200, 200, 200, 200, 200, 200]);
    const placed = taken.filter((status) => status === 200).length;
    expect(await soldUnits()).toBe(placed);
    expect(placed).toBeLessThanOrEqual(6);
  });
});

// --------------------------------------------------------------------------------------------
describe('2. an increment that is not the units of the order', () => {
  beforeEach(() => seedPromotion({ totalUnits: 10, soldUnits: 3 }));
  const ID = idOf('Wrong');
  const order = () => placing(CUSTOMER_UID, ID, [promoted(1)]);

  it('control: increment(1) for one unit', async () => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, new Add(1))])).toBe(200);
    expect(await soldUnits()).toBe(4);
  });

  it.each([
    ['increment(0)', new Add(0)],
    ['increment(2) for one unit', new Add(2)],
    ['increment(-1)', new Add(-1)],
    ['increment(-3), down to 0', new Add(-3)],
    ['increment(0.5)', new Add(0.5)],
    ['increment(1.5)', new Add(1.5)],
    ['the count it had, unchanged', 3],
    ['a lower count', 1],
    ['a text', '4'],
  ])('refuses %s', async (_case, value) => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, value)])).toBe(403);
    expect(await soldUnits()).toBe(3);
  });

  it('refuses taking the units without the write on the promotion (no line priced free of it)', async () => {
    expect(await commit(CUSTOMER_UID, order())).toBe(403);
    expect(await soldUnits()).toBe(3);
  });

  it('refuses an increment and a direct count of soldUnits in one write', async () => {
    // A field in the mask and in a transform at once: the API itself rejects the write.
    const status = await rawCommitMixed([...order()], take(ID, 4));
    expect(status).not.toBe(200);
    expect(await soldUnits()).toBe(3);
  });

  it.each([
    ['increment then a direct count of the same number', [take(ID, new Add(1)), take(ID, 4)]],
    ['a direct count then an increment', [take(ID, 4), take(ID, new Add(1))]],
    ['increment then increment(-1)', [take(ID, new Add(1)), take(ID, new Add(-1))]],
    ['increment(2) then increment(-1)', [take(ID, new Add(2)), take(ID, new Add(-1))]],
    ['increment then a direct lower count', [take(ID, new Add(1)), take(ID, 2)]],
  ])('two writes in one request: %s never leave a count other than +1', async (_case, writes) => {
    const status = await commit(CUSTOMER_UID, [...order(), ...writes]);
    expect([200, 403]).toContain(status);
    expect(await soldUnits()).toBe(status === 200 ? 4 : 3);
  });

  // HOLE (medium): a whole number sent as a double. The rules compare `after.soldUnits ==
  // before.soldUnits + units` and 4.0 == 4 is true, so soldUnits is stored as a double; from then
  // every later increment keeps it a double, and isValidPromotion (`soldUnits is int`) refuses
  // every edit of the staff: the owner can no longer switch the promotion off, rename or extend
  // it until it ends. The SDK never sends this; a modified client does. Fix in takenByOrder (and
  // returnedByCancel): `after.soldUnits is int`. `it.fails` while the hole is open: when the rule
  // is fixed this test fails and must become `it`.
  it.fails('HOLE: refuses increment(1.0) sent as a double, which locks the staff out', async () => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, new Add(new Double(1)))])).toBe(403);
  });

  it.fails('HOLE: refuses a direct count of 4.0 sent as a double', async () => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, new Double(4))])).toBe(403);
  });

  it('the consequence, as it is today: after a double the owner cannot switch it off', async () => {
    const status = await commit(CUSTOMER_UID, [...order(), take(ID, new Add(new Double(1)))]);
    if (status !== 200) return; // the hole is closed: nothing to show
    expect(await soldUnits()).toBe(4);
    await assertFails(
      updateDoc(doc(as('owner-a'), promotionPath(A, 'o00')), {
        active: false,
        switchedOffBy: 'owner-a',
        switchedOffAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    expect((await promotion())?.active).toBe(true);
  });
});

/** The order's writes, then one write naming soldUnits both in its mask and in an increment. */
async function rawCommitMixed(before: RawWrite[], write: RawWrite): Promise<number> {
  const root = `projects/${env.projectId}/databases/(default)/documents`;
  const mixed = {
    update: {
      name: `${root}/${write.path}`,
      fields: { soldUnits: { integerValue: '4' }, lastOrderId: { stringValue: idOf('Wrong') } },
    },
    updateMask: { fieldPaths: ['soldUnits', 'lastOrderId'] },
    updateTransforms: [{ fieldPath: 'soldUnits', increment: { integerValue: '1' } }],
  };
  const response = await fetch(
    `http://${EMULATOR_HOST}:${emulatorPorts().firestore}/v1/${root}:commit`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOf(CUSTOMER_UID, env.projectId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: [...before.map((w) => encode(root, w)), mixed] }),
    },
  );
  await response.text();
  return response.status;
}

// --------------------------------------------------------------------------------------------
describe('3. other fields of the promotion ride along with the increment', () => {
  beforeEach(() => seedPromotion({ totalUnits: 1, soldUnits: 0 }));
  const ID = idOf('Ride');
  const order = () => placing(CUSTOMER_UID, ID, [promoted(1)]);

  it.each([
    ['totalUnits raised', { totalUnits: 100 }],
    ['totalUnits by increment', { totalUnits: new Add(100) }],
    ['totalUnits to null (no cap)', { totalUnits: null }],
    ['maxUnitsPerOrder raised', { maxUnitsPerOrder: 20 }],
    ['the title', { title: 'Otra' }],
    ['endsAt extended', { endsAt: daysFromNow(20) }],
    ['lastCancelledOrderId', { lastCancelledOrderId: ID }],
    ['the price', { priceCents: 100 }],
    ['createdBy', { createdBy: CUSTOMER_UID }],
    ['switchedOffBy', { switchedOffBy: CUSTOMER_UID }],
  ])('refuses the take with %s', async (_case, more) => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, new Add(1), more)])).toBe(403);
    expect(await promotion()).toMatchObject({ soldUnits: 0, totalUnits: 1, maxUnitsPerOrder: 2 });
  });

  it('refuses lastOrderId naming an order that is not created in the same request', async () => {
    await seedTaken(idOf('Older'), CUSTOMER_UID, 1);
    expect(await commit(CUSTOMER_UID, [take(idOf('Older'), new Add(1))])).toBe(403);
  });

  it('refuses moving only lastOrderId (soldUnits untouched)', async () => {
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, 0)])).toBe(403);
  });
});

// --------------------------------------------------------------------------------------------
describe('4. a promotion that cannot be taken', () => {
  const ID = idOf('Gone');
  const order = () => placing(CUSTOMER_UID, ID, [promoted(1)]);

  it.each([
    [
      'switched off',
      { active: false, switchedOffBy: 'owner-a', switchedOffAt: hoursFromNow(-0.5) },
    ],
    ['never published', { active: false }],
    ['ended', { startsAt: hoursFromNow(-3), endsAt: hoursFromNow(-1) }],
    ['not started', { startsAt: hoursFromNow(1), endsAt: daysFromNow(3) }],
    ['out of units', { totalUnits: 3, soldUnits: 3 }],
  ])('refuses increment on a promotion %s', async (_case, change) => {
    await seedPromotion(change);
    const before = await soldUnits();
    expect(await commit(CUSTOMER_UID, [...order(), take(ID, new Add(1))])).toBe(403);
    expect(await soldUnits()).toBe(before);
  });

  it('refuses increment on the promotion of another distributor (alone or with an order of A)', async () => {
    await seedPromotion();
    await seedPromotion({}, B);
    expect(await commit(CUSTOMER_UID, [take(ID, new Add(1), {}, B)])).toBe(403);
    expect(
      await commit(CUSTOMER_UID, [...order(), take(ID, new Add(1)), take(ID, new Add(1), {}, B)]),
    ).toBe(403);
    expect(await soldUnits(B)).toBe(0);
    expect(await soldUnits(A)).toBe(0);
  });

  it('refuses lowering the count of another distributor by naming an order of A', async () => {
    await seedPromotion({ soldUnits: 5 }, B);
    await seedTaken(idOf('Own'), CUSTOMER_UID, 1);
    await seedPromotion({ soldUnits: 1 });
    const writes = [
      ...cancelling(CUSTOMER_UID, idOf('Own')),
      back(idOf('Own'), new Add(-1)),
      back(idOf('Own'), new Add(-1), B),
    ];
    expect(await commit(CUSTOMER_UID, writes)).toBe(403);
    expect(await soldUnits(B)).toBe(5);
  });
});

// --------------------------------------------------------------------------------------------
describe('5. giving units back', () => {
  const OWN = idOf('Mine');
  beforeEach(async () => {
    await seedPromotion({ totalUnits: 4, soldUnits: 4 });
    await seedTaken(OWN, CUSTOMER_UID, 2);
  });

  it('control: cancelling gives back increment(-2)', async () => {
    expect(
      await commit(CUSTOMER_UID, [...cancelling(CUSTOMER_UID, OWN), back(OWN, new Add(-2))]),
    ).toBe(200);
    expect(await soldUnits()).toBe(2);
  });

  it.each([
    ['increment(-1), less than its units', new Add(-1)],
    ['increment(-3), more than its units', new Add(-3)],
    ['increment(-4), all of them', new Add(-4)],
    ['increment(+2)', new Add(2)],
    ['increment(-2.5)', new Add(-2.5)],
    ['a direct 0', 0],
  ])('refuses giving back %s', async (_case, value) => {
    expect(await commit(CUSTOMER_UID, [...cancelling(CUSTOMER_UID, OWN), back(OWN, value)])).toBe(
      403,
    );
    expect(await soldUnits()).toBe(4);
  });

  it('refuses giving back without cancelling', async () => {
    expect(await commit(CUSTOMER_UID, [back(OWN, new Add(-2))])).toBe(403);
    expect(await soldUnits()).toBe(4);
  });

  it('refuses giving back for an order cancelled before', async () => {
    const OLD = idOf('Gone');
    await seedTaken(OLD, CUSTOMER_UID, 2, 'cancelled');
    expect(await commit(CUSTOMER_UID, [back(OLD, new Add(-2))])).toBe(403);
    expect(await soldUnits()).toBe(4);
  });

  it('refuses cancelling twice: eight cancellations of the same order at once give back once', async () => {
    const results = await Promise.all(
      everyone(8).map(() =>
        commit(CUSTOMER_UID, [...cancelling(CUSTOMER_UID, OWN), back(OWN, new Add(-2))]),
      ),
    );
    expect(results.filter((status) => status === 200)).toHaveLength(1);
    expect(await soldUnits()).toBe(2);
  });

  it('refuses cancelling twice through the SDK, each a batch with increment(-2)', async () => {
    const cancelOnce = () => {
      const db = as(CUSTOMER_UID);
      const batch = writeBatch(db);
      const entry = autoId(`Y${Math.random().toString(36).slice(2, 12)}`);
      batch.update(doc(db, orderPath(A, OWN)), {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        cancellation: { reason: 'customerRequest' },
        updatedAt: serverTimestamp(),
        lastEntryId: entry,
      });
      batch.set(
        doc(db, entryPath(A, OWN, entry)),
        logEntry({ from: 'pending', to: 'cancelled', reason: 'customerRequest' }),
      );
      batch.update(doc(db, promotionPath(A, 'o00')), {
        soldUnits: increment(-2),
        lastCancelledOrderId: OWN,
      });
      return batch.commit();
    };
    const results = await Promise.allSettled(everyone(5).map(cancelOnce));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await soldUnits()).toBe(2);
  });

  it('refuses giving the units back to a promotion the order did not take', async () => {
    await seedPromotion({ soldUnits: 3 }, A, 'o01');
    const writes = [...cancelling(CUSTOMER_UID, OWN), back(OWN, new Add(-2), A, 'o01')];
    expect(await commit(CUSTOMER_UID, writes)).toBe(403);
    expect(await soldUnits(A, 'o01')).toBe(3);
  });

  it('refuses a customer cancelling the order of another to free the cap', async () => {
    const other = customer(1);
    expect(await commit(other, [...cancelling(other, OWN), back(OWN, new Add(-2))])).toBe(403);
    expect(await soldUnits()).toBe(4);
  });

  it('refuses cancelling without giving back while the promotion is live (would keep units)', async () => {
    expect(await commit(CUSTOMER_UID, cancelling(CUSTOMER_UID, OWN))).toBe(403);
  });
});

// --------------------------------------------------------------------------------------------
describe('6. the staff moving soldUnits', () => {
  const CANCELLED = idOf('Was');
  beforeEach(async () => {
    await seedPromotion({ totalUnits: 4, soldUnits: 4 });
    await seedTaken(CANCELLED, CUSTOMER_UID, 2, 'cancelled');
  });

  const patches: [string, Record<string, unknown>][] = [
    ['increment(-4)', { soldUnits: increment(-4) }],
    ['increment(+5)', { soldUnits: increment(5) }],
    ['0', { soldUnits: 0 }],
    [
      'increment(-2) naming an order cancelled before',
      {
        soldUnits: increment(-2),
        lastCancelledOrderId: CANCELLED,
      },
    ],
    [
      'increment(-2) with updatedAt like an edit',
      {
        soldUnits: increment(-2),
        updatedAt: serverTimestamp(),
      },
    ],
    ['totalUnits raised', { totalUnits: 50, updatedAt: serverTimestamp() }],
  ];

  for (const uid of ['owner-a', 'dispatcher-a', 'driver-a', 'owner-b', 'dispatcher-b']) {
    it.each(patches)(`${uid} cannot write soldUnits/totalUnits: %s`, async (_case, patch) => {
      await assertFails(updateDoc(doc(as(uid), promotionPath(A, 'o00')), patch));
      expect(await promotion()).toMatchObject({ soldUnits: 4, totalUnits: 4 });
    });
  }

  it('a dispatcher takes the promotion only with a phone order and its exact units', async () => {
    await seedPromotion({ totalUnits: 4, soldUnits: 1 });
    const db = as('dispatcher-a');
    const order = phoneOrder('dispatcher-a', { lines: [promoted(1)] });
    await assertFails(
      placeOrder(db, {
        id: idOf('PhoneX'),
        order,
        byRole: 'dispatcher',
        promotions: { o00: { soldUnits: increment(3) } },
      }),
    );
    await assertSucceeds(
      placeOrder(db, {
        id: idOf('Phone'),
        order,
        byRole: 'dispatcher',
        promotions: { o00: { soldUnits: increment(1) } },
      }),
    );
    expect(await soldUnits()).toBe(2);
  });

  it('a driver cannot take it with a phone order', async () => {
    await seedPromotion({ totalUnits: 4, soldUnits: 1 });
    await assertFails(
      placeOrder(as('driver-a'), {
        id: idOf('Drv'),
        order: phoneOrder('driver-a', { lines: [promoted(1)] }),
        byRole: 'driver',
        promotions: { o00: { soldUnits: increment(1) } },
      }),
    );
    expect(await soldUnits()).toBe(1);
  });
});

// --------------------------------------------------------------------------------------------
describe('7. one promotion per line and the exact total (invariant 12)', () => {
  beforeEach(() => seedPromotion({ totalUnits: 10, soldUnits: 0 }));
  const ID = idOf('Total');

  const withOrder = (lines: Record<string, unknown>[], totalCents?: number): RawWrite[] => {
    const writes = placing(CUSTOMER_UID, ID, lines);
    const first = writes[0];
    if (first && totalCents !== undefined) first.fields = { ...first.fields, totalCents };
    return writes;
  };

  it.each([
    ['a total one cent above the lines', [promoted(1)], 4801],
    ['a total at list price with the promotion taken', [promoted(1)], 5200],
    ['a total one cent below the lines', [promoted(1)], 4799],
  ])('refuses %s', async (_case, lines, total) => {
    expect(await commit(CUSTOMER_UID, [...withOrder(lines, total), take(ID, new Add(1))])).toBe(
      403,
    );
    expect(await soldUnits()).toBe(0);
  });

  it.each([
    ['two promotions in one line (a list)', promoted(1, { promotionId: ['o00', 'o01'] })],
    [
      'the promotion price with no promotion named',
      promoted(1, { promotionId: null, promotionTitle: null }),
    ],
    ['a discount that does not match', promoted(1, { discountCents: 0 })],
    [
      'a lower price than the promotion gives',
      promoted(1, { unitPriceCents: 4700, discountCents: 500 }),
    ],
    ['three units, over the cap per order', promoted(3)],
  ])('refuses a line with %s', async (_case, bad) => {
    const units = Number(bad.quantity);
    expect(await commit(CUSTOMER_UID, [...withOrder([bad]), take(ID, new Add(units))])).toBe(403);
    expect(await soldUnits()).toBe(0);
  });

  it('refuses the same promotion split over two lines past its cap per order', async () => {
    const lines = [promoted(2), promoted(1, { productId: 'p03' })];
    await seedPromotion({ totalUnits: 10, soldUnits: 0, productIds: ['p00', 'p03'] });
    expect(await commit(CUSTOMER_UID, [...withOrder(lines), take(ID, new Add(3))])).toBe(403);
    expect(await soldUnits()).toBe(0);
  });
});
