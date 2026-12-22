// Attacks on what closed phase 4 (PLAN 4.2, 4.4, 4.6; §11 2026-12-13): promotions in an order,
// units given back by a cancellation, ratings apart, the reserved id of a phone order and the
// accepted versions of the legal texts. The client here is a modified one calling the SDK.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_PROMOTIONS_PER_ORDER as MAX } from '../../src/domain/orders/constants';
import type { OrderStatus } from '../../src/domain/orders/status';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  daysFromNow,
  type Db,
  productPath,
  promotionDoc,
  promotionPath,
  seedDoc,
  seedWorld,
  userDoc,
  verified,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId,
  entryPath,
  line,
  livePath,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  newRating,
  orderId,
  orderPath,
  phoneOrder,
  placeOrder,
  ratingPath,
  seedCatalog,
  seedDrivers,
  seedOrder,
  storedOrder,
} from './order-helpers';
import { Add, NOW, rawCommit, type RawWrite } from './raw-commit';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const TITLE = 'Precio especial';
const SIX = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];
const HOUR_MS = 3_600_000;
const hoursFromNow = (hours: number) => Timestamp.fromMillis(Date.now() + hours * HOUR_MS);
const as = (uid: string) => verified(env, uid);

/** A line of p00 at `unit` under `promotionId`, its title and discount consistent. */
function priced(
  quantity: number,
  unit: number,
  promotionId: string | null = 'o00',
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  const list = Number(change.listPriceCents ?? 5200);
  return line({
    quantity,
    listPriceCents: list,
    unitPriceCents: unit,
    discountCents: (list - unit) * quantity,
    promotionId,
    promotionTitle: promotionId === null ? null : TITLE,
    ...change,
  });
}

/** A promotion of `d` live since an hour ago, written with the rules off. */
function seedPromotion(slot: string, change: Record<string, unknown> = {}, d = A) {
  const before = hoursFromNow(-1);
  return seedDoc(
    env,
    promotionPath(d, slot),
    promotionDoc({ startsAt: before, createdAt: before, updatedAt: before, ...change }),
  );
}

const totalOf = (lines: Record<string, unknown>[]) =>
  lines.reduce((sum, l) => sum + Number(l.unitPriceCents) * Number(l.quantity), 0);

/** An order of the customer that took promotions half an hour ago, the rules off. */
function seedTakenOrder(
  label: string,
  status: OrderStatus,
  lines: Record<string, unknown>[],
  d = A,
) {
  const taken = { lines, totalCents: totalOf(lines), createdAt: hoursFromNow(-0.5) };
  return seedOrder(env, orderId(label), storedOrder(status, taken), d);
}

async function patchDirectly(path: string, patch: Record<string, unknown>) {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), path), patch),
  );
}

async function soldUnits(slot = 'o00', d = A): Promise<unknown> {
  let value: unknown;
  await env.withSecurityRulesDisabled(async (context) => {
    value = (await getDoc(doc(context.firestore(), promotionPath(d, slot)))).get('soldUnits');
  });
  return value;
}

/** The batch of a cancellation, left open so an attack can add writes to it. */
function cancelling(db: Db, uid: string, byRole: string, label: string, from: OrderStatus, d = A) {
  const id = orderId(label);
  const entry = entryId(`${label}x`);
  const reason = byRole === 'customer' ? 'customerRequest' : 'duplicate';
  const batch = writeBatch(db);
  batch.update(doc(db, orderPath(d, id)), {
    status: 'cancelled',
    cancelledAt: serverTimestamp(),
    cancellation: { reason },
    updatedAt: serverTimestamp(),
    lastEntryId: entry,
  });
  batch.set(
    doc(db, entryPath(d, id, entry)),
    logEntry({
      from,
      to: 'cancelled',
      byUid: uid,
      byRole,
      driverUid: from === 'pending' ? null : 'driver-a',
      reason,
    }),
  );
  return batch;
}

beforeAll(async () => {
  env = await createEnv('phase4-closing-attacks');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedCatalog(env, B);
  for (const d of [A, B]) {
    for (const slot of SIX) {
      await patchDirectly(productPath(d, slot), { promotedUntil: daysFromNow(30) });
    }
    await patchDirectly(`distributors/${d}`, { maxCylindersPerOrder: 6 });
  }
});

// --------------------------------------------------------------------------------------------
describe('1. two writes of the same promotion in one request', () => {
  beforeEach(async () => {
    await seedPromotion('o00', { soldUnits: 10, totalUnits: 10 });
    await seedTakenOrder('twice', 'pending', [priced(2, 4800)]);
  });

  it('a customer cannot give the units of one cancellation back twice', async () => {
    const db = as(CUSTOMER_UID);
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'twice', 'pending');
    const promo = doc(db, promotionPath(A, 'o00'));
    batch.update(promo, { soldUnits: 8, lastCancelledOrderId: orderId('twice') });
    batch.update(promo, { soldUnits: 6, lastCancelledOrderId: orderId('twice') });
    await assertFails(batch.commit());
    expect(await soldUnits()).toBe(10);
  });

  it('nor three times with increments', async () => {
    const db = as(CUSTOMER_UID);
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'twice', 'pending');
    const promo = doc(db, promotionPath(A, 'o00'));
    const back = { soldUnits: increment(-2), lastCancelledOrderId: orderId('twice') };
    batch.update(promo, back).update(promo, back).update(promo, back);
    await assertFails(batch.commit());
    expect(await soldUnits()).toBe(10);
  });

  it('nor the office by alternating two cancellations', async () => {
    await seedTakenOrder('other', 'pending', [priced(2, 4800)]);
    const db = as('dispatcher-a');
    const batch = cancelling(db, 'dispatcher-a', 'dispatcher', 'twice', 'pending');
    const second = entryId('otherx');
    batch.update(doc(db, orderPath(A, orderId('other'))), {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
      cancellation: { reason: 'duplicate' },
      updatedAt: serverTimestamp(),
      lastEntryId: second,
    });
    batch.set(
      doc(db, entryPath(A, orderId('other'), second)),
      logEntry({
        from: 'pending',
        to: 'cancelled',
        byUid: 'dispatcher-a',
        byRole: 'dispatcher',
        reason: 'duplicate',
      }),
    );
    const promo = doc(db, promotionPath(A, 'o00'));
    ['twice', 'other', 'twice', 'other'].forEach((label, index) => {
      batch.update(promo, { soldUnits: 8 - 2 * index, lastCancelledOrderId: orderId(label) });
    });
    await assertFails(batch.commit());
    expect(await soldUnits()).toBe(10);
  });

  it('an order cannot count its units twice to use up the offer', async () => {
    await seedPromotion('o01', { soldUnits: 0, totalUnits: 10 });
    const db = as(CUSTOMER_UID);
    const id = orderId('hoard');
    const entry = entryId('hoard');
    const lines = [priced(2, 4800, 'o01')];
    const batch = writeBatch(db);
    batch.set(doc(db, orderPath(A, id)), {
      ...newOrder(CUSTOMER_UID, { lines }),
      lastEntryId: entry,
    });
    batch.set(doc(db, contactPath(A, id)), newContact(CUSTOMER_UID));
    batch.set(doc(db, entryPath(A, id, entry)), logEntry());
    batch.set(doc(db, livePath(A, CUSTOMER_UID)), { orderId: id, updatedAt: serverTimestamp() });
    const promo = doc(db, promotionPath(A, 'o01'));
    batch.update(promo, { soldUnits: 2, lastOrderId: id });
    batch.update(promo, { soldUnits: 4, lastOrderId: id });
    await assertFails(batch.commit());
    expect(await soldUnits('o01')).toBe(0);
  });

  it.each([
    ['once', [4]],
    ['twice', [4, 2]],
  ])(
    'an order created and cancelled in one request, giving back %s, leaves the count alone',
    async (_case, returns) => {
      await seedPromotion('o01', { soldUnits: 4, totalUnits: 10 });
      const db = as(CUSTOMER_UID);
      const id = orderId('flash');
      const entry = entryId('flash');
      const lines = [priced(2, 4800, 'o01')];
      const batch = writeBatch(db);
      batch.set(doc(db, orderPath(A, id)), {
        ...newOrder(CUSTOMER_UID, { lines }),
        lastEntryId: entry,
      });
      batch.update(doc(db, orderPath(A, id)), {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        cancellation: { reason: 'customerRequest' },
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, contactPath(A, id)), newContact(CUSTOMER_UID));
      batch.set(
        doc(db, entryPath(A, id, entry)),
        logEntry({ to: 'cancelled', reason: 'customerRequest' }),
      );
      batch.set(doc(db, livePath(A, CUSTOMER_UID)), { orderId: id, updatedAt: serverTimestamp() });
      const promo = doc(db, promotionPath(A, 'o01'));
      batch.update(promo, { soldUnits: 6, lastOrderId: id });
      returns.forEach((left) => batch.update(promo, { soldUnits: left, lastCancelledOrderId: id }));
      await Promise.allSettled([batch.commit()]);
      expect(await soldUnits('o01')).toBe(4);
    },
  );
});

// --------------------------------------------------------------------------------------------
// The same through the REST API: the writes travel one by one, as a modified client sends them.
// The emulator compares the document before the request with the one after it for every write.
describe('1b. raw commits with several writes of one document', () => {
  const commit = (uid: string, writes: RawWrite[]) => rawCommit(env.projectId, uid, writes);
  const promo = (fields: Record<string, unknown>): RawWrite => ({
    path: promotionPath(A, 'o00'),
    fields,
  });
  const RAW = orderId('raw');
  const ENTRY = entryId('raw');
  const log = (fields: Record<string, unknown>): RawWrite => ({
    path: entryPath(A, RAW, ENTRY),
    fields: logEntry({ at: NOW, ...fields }),
  });

  describe('the customer cancels and gives units back', () => {
    const cancellation: RawWrite[] = [
      {
        path: orderPath(A, RAW),
        fields: {
          status: 'cancelled',
          cancelledAt: NOW,
          cancellation: { reason: 'customerRequest' },
          updatedAt: NOW,
          lastEntryId: ENTRY,
        },
      },
      log({ from: 'pending', to: 'cancelled', reason: 'customerRequest' }),
    ];
    const back = (soldUnits: unknown) => promo({ soldUnits, lastCancelledOrderId: RAW });

    beforeEach(async () => {
      await seedPromotion('o00', { soldUnits: 5, totalUnits: 5 });
      await seedTakenOrder('raw', 'pending', [priced(2, 4800)]);
    });

    it('control: once', async () => {
      expect(await commit(CUSTOMER_UID, [...cancellation, back(3)])).toBe(200);
      expect(await soldUnits()).toBe(3);
    });

    it.each([
      ['in a chain', [back(3), back(1)]],
      ['in a chain written before the cancellation ends', [back(1), back(3), back(1)]],
      ['by increments', [back(new Add(-2)), back(new Add(-2))]],
      ['below zero', [back(3), back(1), back(-1)]],
      ['below zero by increments', [back(new Add(-2)), back(new Add(-2)), back(new Add(-2))]],
    ])('refuses giving back more than its units %s', async (_case, writes) => {
      expect(await commit(CUSTOMER_UID, [...cancellation, ...writes])).toBe(403);
      expect(await commit(CUSTOMER_UID, [...writes, ...cancellation])).toBe(403);
      expect(await soldUnits()).toBe(5);
    });
  });

  describe('the customer orders and takes units', () => {
    const order = {
      ...newOrder(CUSTOMER_UID, { lines: [priced(2, 4800)] }),
      createdAt: NOW,
      updatedAt: NOW,
      lastEntryId: ENTRY,
    };
    const placing: RawWrite[] = [
      { path: orderPath(A, RAW), fields: order },
      { path: contactPath(A, RAW), fields: newContact(CUSTOMER_UID, { createdAt: NOW }) },
      log({}),
      { path: livePath(A, CUSTOMER_UID), fields: { orderId: RAW, updatedAt: NOW } },
    ];
    const take = (soldUnits: unknown) => promo({ soldUnits, lastOrderId: RAW });

    beforeEach(() => seedPromotion('o00', { totalUnits: 10 }));

    it('control: once', async () => {
      expect(await commit(CUSTOMER_UID, [...placing, take(new Add(2))])).toBe(200);
      expect(await soldUnits()).toBe(2);
    });

    it.each([
      ['in a chain', [take(2), take(4)]],
      ['by increments', [take(new Add(2)), take(new Add(2)), take(new Add(2))]],
    ])('refuses counting its units more than once %s', async (_case, writes) => {
      expect(await commit(CUSTOMER_UID, [...placing, ...writes])).toBe(403);
      expect(await soldUnits()).toBe(0);
    });
  });

  describe('the driver moves the order', () => {
    const step = (status: string, stamp: string, more: Record<string, unknown> = {}): RawWrite => ({
      path: orderPath(A, RAW),
      fields: { status, [stamp]: NOW, updatedAt: NOW, lastEntryId: ENTRY, ...more },
    });
    const moved = (from: string, to: string) =>
      log({ from, to, byUid: 'driver-a', byRole: 'driver', driverUid: 'driver-a' });
    const payment = { method: 'yape', amountCents: 10400 };
    const ON_THE_WAY = step('onTheWay', 'onTheWayAt');
    const ARRIVED = step('arrived', 'arrivedAt');
    const DELIVERED = step('delivered', 'deliveredAt', { payment });

    beforeEach(async () => {
      await seedDrivers(env);
      await seedOrder(env, RAW, storedOrder('assigned'));
    });

    it('control: one step', async () => {
      const writes = [ON_THE_WAY, moved('assigned', 'onTheWay')];
      expect(await commit('driver-a', writes)).toBe(200);
    });

    it.each([
      ['arrived', [ON_THE_WAY, ARRIVED]],
      ['delivered', [ON_THE_WAY, ARRIVED, DELIVERED]],
    ])('refuses reaching %s in one request with one line in the log', async (to, steps) => {
      expect(await commit('driver-a', [...steps, moved('assigned', to)])).toBe(403);
    });
  });
});

// --------------------------------------------------------------------------------------------
describe('2. a line that names its promotion or product in another spelling', () => {
  // The rule of the promotion prices only the lines whose promotionId equals its slot, and the
  // contact reads the promotion by a path built with it: both must mean the same slot.
  it.each(['o00/', '/o00', 'o00//', './o00', 'x/../o00', '%6f00', 'o00 ', 'O00', '`o00`'])(
    'refuses a line at S/ 0.01 under "%s" next to one that takes o00',
    async (spelling) => {
      await seedPromotion('o00');
      await assertFails(
        placeOrder(as(CUSTOMER_UID), {
          order: newOrder(CUSTOMER_UID, { lines: [priced(1, 4800), priced(3, 1, spelling)] }),
          promotions: { o00: { soldUnits: 1 } },
        }),
      );
    },
  );

  it.each([
    ['a number', 0],
    ['a truth value', false],
    ['a list', ['o00']],
    ['a map', { id: 'o00' }],
    ['an empty text', ''],
  ])('refuses %s as the promotion of a line', async (_case, promotionId) => {
    await seedPromotion('o00');
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        order: newOrder(CUSTOMER_UID, {
          lines: [priced(1, 4800), priced(1, 1, 'o00', { promotionId })],
        }),
        promotions: { o00: { soldUnits: 1 } },
      }),
    );
  });

  it('refuses a reference to the promotion as the promotion of a line', async () => {
    await seedPromotion('o00');
    const db = as(CUSTOMER_UID);
    const promotionId = doc(db, promotionPath(A, 'o00'));
    await assertFails(
      placeOrder(db, {
        order: newOrder(CUSTOMER_UID, {
          lines: [priced(1, 4800), priced(1, 1, 'o00', { promotionId })],
        }),
        promotions: { o00: { soldUnits: 1 } },
      }),
    );
  });

  it.each(['p00/', '/p00', 'p00//', './p00'])(
    'refuses a product written as "%s", also by phone',
    async (productId) => {
      const lines = [line({ productId })];
      await assertFails(placeOrder(as(CUSTOMER_UID), { order: newOrder(CUSTOMER_UID, { lines }) }));
      await assertFails(placeOrder(as('owner-a'), { order: phoneOrder('owner-a', { lines }) }));
    },
  );

  it.each([
    ['of B by a path upwards', `../../${B}/orders/${orderId('inB')}`],
    ['with a slash at the end', `${orderId('inA')}/`],
    ['that is an entry of the log', `${orderId('inA')}/history/${entryId('seeded')}`],
  ])('A gives nothing back for an order %s while B cancels one', async (_case, named) => {
    await seedPromotion('o00', { soldUnits: 4 });
    await seedTakenOrder('inA', 'pending', [priced(2, 4800)]);
    await seedTakenOrder('inB', 'pending', [priced(2, 4800, null)], B);
    const db = as(CUSTOMER_UID);
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'inB', 'pending', B);
    batch.update(doc(db, promotionPath(A, 'o00')), { soldUnits: 2, lastCancelledOrderId: named });
    await assertFails(batch.commit());
  });
});

// --------------------------------------------------------------------------------------------
describe(`3. more than ${MAX} promotions in one order`, () => {
  const slots = ['o00', 'o01', 'o02', 'o03', 'o04', 'o05'];
  const lines = (count: number) => slots.slice(0, count).map((slot) => priced(1, 4800, slot));
  const taken = (count: number) =>
    Object.fromEntries(slots.slice(0, count).map((slot) => [slot, { soldUnits: 1 }]));

  beforeEach(async () => {
    for (const slot of slots) await seedPromotion(slot);
  });

  it(`control: takes ${MAX}`, async () => {
    await assertSucceeds(
      placeOrder(as(CUSTOMER_UID), {
        order: newOrder(CUSTOMER_UID, { lines: lines(MAX) }),
        promotions: taken(MAX),
      }),
    );
  });

  it.each([4, 5, 6])('refuses %i from the app', async (count) => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        order: newOrder(CUSTOMER_UID, { lines: lines(count) }),
        promotions: taken(count),
      }),
    );
  });

  it('refuses 4 by phone', async () => {
    await assertFails(
      placeOrder(as('dispatcher-a'), {
        order: phoneOrder('dispatcher-a', { lines: lines(4) }),
        byRole: 'dispatcher',
        promotions: taken(4),
      }),
    );
  });

  it(`control: takes ${MAX} over six lines, none at list price`, async () => {
    await assertSucceeds(
      placeOrder(as(CUSTOMER_UID), {
        order: newOrder(CUSTOMER_UID, { lines: [...lines(MAX), ...lines(MAX)] }),
        promotions: Object.fromEntries(slots.slice(0, MAX).map((slot) => [slot, { soldUnits: 2 }])),
      }),
    );
  });

  it('refuses 4 among six lines, none at list price', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        order: newOrder(CUSTOMER_UID, { lines: [...lines(4), ...lines(2)] }),
        promotions: {
          o00: { soldUnits: 2 },
          o01: { soldUnits: 2 },
          o02: { soldUnits: 1 },
          o03: { soldUnits: 1 },
        },
      }),
    );
  });
});

// --------------------------------------------------------------------------------------------
describe('4. the rating and the driver', () => {
  const DONE = orderId('done');

  beforeEach(async () => {
    await seedDrivers(env);
    await seedOrder(env, DONE, storedOrder('delivered'));
  });

  const rating = (db: Db, id = DONE, d = A) => getDoc(doc(db, ratingPath(d, id)));

  it('a driver that ordered for itself and delivered it does not rate itself', async () => {
    const own = orderId('own');
    await seedOrder(
      env,
      own,
      storedOrder('delivered', { customerUid: 'driver-a', createdBy: 'driver-a' }),
    );
    await assertFails(
      setDoc(
        doc(as('driver-a'), ratingPath(A, own)),
        newRating({ customerUid: 'driver-a', score: 5 }),
      ),
    );
  });

  it.each(['driver-a', 'driver-b', CUSTOMER_UID])(
    '%s reaches no rating by a group query or a filtered one',
    async (uid) => {
      await seedDoc(env, ratingPath(A, DONE), newRating());
      await assertFails(
        getDocs(
          query(
            collectionGroup(as(uid), 'ratings'),
            where('driverUid', '==', 'driver-a'),
            limit(5),
          ),
        ),
      );
      await assertFails(
        getDocs(
          query(
            collection(as(uid), `distributors/${A}/ratings`),
            where('customerUid', '==', CUSTOMER_UID),
            where('driverUid', '==', 'driver-a'),
            limit(1),
          ),
        ),
      );
    },
  );

  it('a driver gets the same refusal whether its delivery was rated or not, also once off', async () => {
    await assertFails(rating(as('driver-a')));
    await seedDoc(env, ratingPath(A, DONE), newRating());
    await assertFails(rating(as('driver-a')));
    await patchDirectly(`distributors/${A}/members/driver-a`, { active: false });
    await assertFails(rating(as('driver-a')));
  });

  it('a driver that is a customer of B reads the rating it gave there, and no other', async () => {
    const mine = orderId('mine');
    await seedDoc(env, ratingPath(A, DONE), newRating());
    await seedOrder(
      env,
      mine,
      storedOrder('delivered', {
        customerUid: 'driver-a',
        createdBy: 'driver-a',
        driverUid: 'driver-b',
      }),
      B,
    );
    await assertSucceeds(
      setDoc(
        doc(as('driver-a'), ratingPath(B, mine)),
        newRating({ customerUid: 'driver-a', driverUid: 'driver-b' }),
      ),
    );
    await assertSucceeds(rating(as('driver-a'), mine, B));
    await assertFails(rating(as('driver-b'), mine, B));
    await assertFails(rating(as('driver-a')));
  });

  it.each(['driver-a', 'owner-a', 'dispatcher-a'])(
    '%s writes no rating, in its name or in the name of the customer',
    async (uid) => {
      const ref = doc(as(uid), ratingPath(A, DONE));
      await assertFails(setDoc(ref, newRating()));
      await assertFails(setDoc(ref, newRating({ customerUid: uid })));
    },
  );

  it('the customer does not rate a driver that did not bring the gas', async () => {
    await assertFails(
      setDoc(doc(as(CUSTOMER_UID), ratingPath(A, DONE)), newRating({ driverUid: 'driver-a2' })),
    );
  });
});

// --------------------------------------------------------------------------------------------
describe('5. asking for an order id that does not exist', () => {
  const missing = orderId('never');
  const ask = (uid: string) => getDoc(doc(as(uid), orderPath(A, missing)));

  it.each(['owner-a', 'dispatcher-a'])('control: %s reads it as missing', async (uid) => {
    expect((await assertSucceeds(ask(uid))).exists()).toBe(false);
  });

  it.each(['driver-a', CUSTOMER_UID, 'owner-b', 'dispatcher-b', 'driver-b'])(
    '%s is refused, the same as for an order of somebody else',
    async (uid) => {
      await assertFails(ask(uid));
      await seedOrder(
        env,
        missing,
        storedOrder('delivered', { customerUid: 'somebody', driverUid: 'driver-a2' }),
      );
      await assertFails(ask(uid));
    },
  );

  it('a switched-off dispatcher and a visitor are refused', async () => {
    await patchDirectly(`distributors/${A}/members/dispatcher-a`, { active: false });
    await assertFails(ask('dispatcher-a'));
    await assertFails(getDoc(doc(anonymous(env), orderPath(A, missing))));
  });

  it.each(['driver-a', CUSTOMER_UID, 'owner-b'])(
    'the contact and the log of a missing order stay closed to %s',
    async (uid) => {
      await assertFails(getDoc(doc(as(uid), contactPath(A, missing))));
      await assertFails(getDoc(doc(as(uid), entryPath(A, missing, entryId('none')))));
    },
  );

  it('a phone order retried with its id is not written again nor counts its units twice', async () => {
    await seedPromotion('o00');
    const place = (sold: number) =>
      placeOrder(as('dispatcher-a'), {
        id: missing,
        order: phoneOrder('dispatcher-a', { lines: [priced(1, 4800)] }),
        byRole: 'dispatcher',
        promotions: { o00: { soldUnits: sold } },
      });
    await assertSucceeds(place(1));
    await assertFails(place(2));
    await assertFails(place(1));
    expect(await soldUnits()).toBe(1);
  });

  it('a customer cannot take over the id of a phone order, not even a finished one', async () => {
    await seedOrder(
      env,
      missing,
      storedOrder('cancelled', { origin: 'phone', customerUid: null, createdBy: 'owner-a' }),
    );
    await assertFails(placeOrder(as(CUSTOMER_UID), { id: missing, order: newOrder(CUSTOMER_UID) }));
  });
});

// --------------------------------------------------------------------------------------------
describe('6. using up or inflating an offer', () => {
  it('a customer with a live order takes no more units of the offer', async () => {
    await seedPromotion('o00', { totalUnits: 10 });
    const take = (label: string, sold: number) =>
      placeOrder(as(CUSTOMER_UID), {
        id: orderId(label),
        order: newOrder(CUSTOMER_UID, { lines: [priced(2, 4800)] }),
        promotions: { o00: { soldUnits: sold } },
      });
    await assertSucceeds(take('hold1', 2));
    await assertFails(take('hold2', 4));
    expect(await soldUnits()).toBe(2);
  });

  it('a blocked account takes no units, and its pending order gives back exactly its own', async () => {
    await seedPromotion('o00', { soldUnits: 2, totalUnits: 10 });
    await seedTakenOrder('blk', 'pending', [priced(2, 4800)]);
    await seedDoc(env, `distributors/${A}/blockedCustomers/${CUSTOMER_UID}`, {
      orderId: orderId('blk'),
      blockedBy: 'owner-a',
      blockedAt: hoursFromNow(-0.1),
      reason: null,
    });
    const db = as(CUSTOMER_UID);
    await assertFails(
      placeOrder(db, {
        id: orderId('blk2'),
        order: newOrder(CUSTOMER_UID, { lines: [priced(2, 4800)] }),
        promotions: { o00: { soldUnits: 4 } },
      }),
    );
    await assertFails(cancelling(db, CUSTOMER_UID, 'customer', 'blk', 'pending').commit());
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'blk', 'pending');
    batch.update(doc(db, promotionPath(A, 'o00')), {
      soldUnits: 0,
      lastCancelledOrderId: orderId('blk'),
    });
    await assertSucceeds(batch.commit());
  });

  it('the customer of a read-only distributor gives back no more than its units', async () => {
    await seedPromotion('o00', { soldUnits: 6 }, SUSPENDED);
    await seedTakenOrder('sus', 'pending', [priced(2, 4800)], SUSPENDED);
    const db = as(CUSTOMER_UID);
    const back = (left: number) => {
      const batch = cancelling(db, CUSTOMER_UID, 'customer', 'sus', 'pending', SUSPENDED);
      batch.update(doc(db, promotionPath(SUSPENDED, 'o00')), {
        soldUnits: left,
        lastCancelledOrderId: orderId('sus'),
      });
      return batch.commit();
    };
    await assertFails(back(3));
    await assertSucceeds(back(4));
  });

  it('a return cannot also name the order as one that took the promotion', async () => {
    await seedPromotion('o00', { soldUnits: 4 });
    await seedTakenOrder('swap', 'pending', [priced(2, 4800)]);
    const db = as(CUSTOMER_UID);
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'swap', 'pending');
    batch.update(doc(db, promotionPath(A, 'o00')), {
      soldUnits: 2,
      lastCancelledOrderId: orderId('swap'),
      lastOrderId: orderId('swap'),
    });
    await assertFails(batch.commit());
  });

  it('a move of the order that is not a cancellation gives nothing back', async () => {
    await seedDrivers(env);
    await seedPromotion('o00', { soldUnits: 4 });
    await seedTakenOrder('move', 'assigned', [priced(2, 4800)]);
    await assertFails(
      moveOrder(as('driver-a'), {
        id: orderId('move'),
        patch: { status: 'onTheWay', onTheWayAt: serverTimestamp() },
        entry: logEntry({
          from: 'assigned',
          to: 'onTheWay',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });

  it.each([CUSTOMER_UID, 'owner-a', 'dispatcher-a', 'driver-a'])(
    '%s cannot remove the traces of a promotion to count an order again',
    async (uid) => {
      await seedPromotion('o00', {
        soldUnits: 4,
        lastOrderId: orderId('t1'),
        lastCancelledOrderId: orderId('t2'),
      });
      const ref = doc(as(uid), promotionPath(A, 'o00'));
      const updatedAt = serverTimestamp();
      await assertFails(updateDoc(ref, { lastOrderId: deleteField(), updatedAt }));
      await assertFails(updateDoc(ref, { lastCancelledOrderId: deleteField(), updatedAt }));
    },
  );

  it('an order of a slot written anew does not move the count of the new promotion', async () => {
    await seedPromotion('o00', { soldUnits: 5, totalUnits: 5, endsAt: hoursFromNow(-0.1) });
    await seedTakenOrder('slot', 'pending', [priced(2, 4800)]);
    await assertSucceeds(
      setDoc(doc(as('owner-a'), promotionPath(A, 'o00')), promotionDoc({ totalUnits: 5 })),
    );
    await patchDirectly(promotionPath(A, 'o00'), { soldUnits: 5 });
    const db = as(CUSTOMER_UID);
    const batch = cancelling(db, CUSTOMER_UID, 'customer', 'slot', 'pending');
    batch.update(doc(db, promotionPath(A, 'o00')), {
      soldUnits: 3,
      lastCancelledOrderId: orderId('slot'),
    });
    await assertFails(batch.commit());
    await assertSucceeds(cancelling(db, CUSTOMER_UID, 'customer', 'slot', 'pending').commit());
    expect(await soldUnits()).toBe(5);
  });
});

// --------------------------------------------------------------------------------------------
describe('7. versions of the legal texts that no longer count', () => {
  /** A newcomer signs its profile and its two history entries with these versions. */
  function signUp(uid: string, versions: Record<'terms' | 'privacy', string>) {
    const db = as(uid);
    const batch = writeBatch(db);
    const acceptedAt = serverTimestamp();
    batch.set(doc(db, `users/${uid}`), {
      ...userDoc(),
      terms: { version: versions.terms, acceptedAt },
      privacy: { version: versions.privacy, acceptedAt },
    });
    for (const [text, version] of Object.entries(versions)) {
      batch.set(doc(db, `users/${uid}/acceptances/${text}-${version}`), {
        document: text,
        version,
        acceptedAt,
      });
    }
    return batch.commit();
  }

  it('control: a new profile accepts terms 0.11 and privacy 0.12', async () => {
    await assertSucceeds(signUp('newcomer', { terms: '0.11', privacy: '0.12' }));
  });

  it.each([
    { terms: '0.10', privacy: '0.12' },
    { terms: '0.11', privacy: '0.11' },
    { terms: '0.11', privacy: '0.10' },
    { terms: '0.12', privacy: '0.12' },
    { terms: '0.1', privacy: '0.12' },
    { terms: '0.11 ', privacy: '0.12' },
  ])('refuses a new profile with terms $terms and privacy $privacy', async (versions) => {
    await assertFails(signUp('newcomer', versions));
  });
});
