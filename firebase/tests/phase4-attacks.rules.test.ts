// Rules-breaker, phase 4 (orders, contacts, log, liveOrders, shifts and their stock, the launch
// switch and blocked accounts): a modified client calling the SDK with its own session. Every
// case here is an attack; a positive control sits next to the attacks that need one, so a
// refusal cannot come from a broken setup. A case marked `it.fails` is a hole the rules still
// leave open: it turns red the day the rule is fixed, and then the marker goes.
// Invented names and numbers: the repo is public.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEnv,
  CUSTOMER_UID,
  LAUNCH_PATH,
  memberDoc,
  MEMBER_NAME,
  movementPath,
  plantStockPath,
  seedDoc,
  seedProfile,
  seedWorld,
  signedInAnonymously,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId,
  entryPath,
  INACTIVE_DRIVER,
  line,
  livePath,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  newRating,
  orderId,
  orderPath,
  OTHER_DRIVER,
  phoneOrder,
  placeOrder,
  ratingPath,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  approveShift,
  departureIdOf,
  helperPointerPath,
  MOTO_COPY,
  newShift,
  openShift,
  pointerPath,
  seedFleet,
  seedShift,
  shiftId,
  shiftPath,
} from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const EXPIRED = WORLD.expired.d;
const OTHER_CUSTOMER = 'customer-2';
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));

const PENDING = orderId('atkPend');
const PENDING_2 = orderId('atkPend2');
const ASSIGNED = orderId('atkAsg');
const ON_THE_WAY = orderId('atkWay');
const ARRIVED = orderId('atkArr');
const DELIVERED = orderId('atkDel');
const CANCELLED = orderId('atkCan');
const PHONE = orderId('atkPhone');
const REASSIGNED = orderId('atkReas');
const ORDER_B = orderId('atkB');
const REQUESTED_SHIFT = shiftId('AtkReq');

const as = (uid: string) => verified(env, uid);
const blockPath = (d: string, uid: string) => `distributors/${d}/blockedCustomers/${uid}`;

/** Every order of A the attacks start from; the shift of driver-a is free (names none). */
async function seedOrders(): Promise<void> {
  await seedOrder(env, PENDING, storedOrder('pending'));
  await seedOrder(env, PENDING_2, storedOrder('pending'));
  await seedOrder(env, ASSIGNED, storedOrder('assigned'));
  await seedOrder(env, ON_THE_WAY, storedOrder('onTheWay'));
  await seedOrder(env, ARRIVED, storedOrder('arrived'));
  await seedOrder(env, DELIVERED, storedOrder('delivered'));
  await seedOrder(env, CANCELLED, storedOrder('cancelled'));
  await seedOrder(
    env,
    PHONE,
    storedOrder('delivered', { origin: 'phone', customerUid: null, createdBy: 'owner-a' }),
  );
  // Given first to driver-a, then reassigned to driver-a2.
  await seedOrder(
    env,
    REASSIGNED,
    storedOrder('assigned', { driverUid: OTHER_DRIVER, shiftId: shiftOf(OTHER_DRIVER) }),
  );
  await seedOrder(env, ORDER_B, storedOrder('pending'), B);
}

beforeAll(async () => {
  env = await createEnv('phase4-attacks');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedCatalog(env, B);
  await seedDrivers(env);
  await seedShiftOf(env, 'driver-b', {}, B);
  await seedFleet(env, A);
  await seedProfile(env, OTHER_CUSTOMER);
  // Two more drivers of A with no shift yet.
  for (const uid of ['driver-a3', 'driver-a4']) {
    await seedDoc(
      env,
      `distributors/${A}/members/${uid}`,
      memberDoc(A, uid, 'driver', { createdAt: PAST, updatedAt: PAST }),
    );
  }
  await seedOrders();
});

/** The batch of a driver accepting `id` with its own shift. */
function accept(uid: string, id: string, label = `${uid.slice(-2)}${id.slice(3, 8)}`) {
  return moveOrder(as(uid), {
    id,
    entryLabel: label,
    patch: {
      status: 'assigned',
      driverUid: uid,
      shiftId: shiftOf(uid),
      assignedAt: serverTimestamp(),
    },
    entry: logEntry({
      from: 'pending',
      to: 'assigned',
      byUid: uid,
      byRole: 'driver',
      driverUid: uid,
    }),
    shift: shiftOf(uid),
  });
}

/** The customer cancelling its own pending order. */
function customerCancels(id: string, change: Record<string, unknown> = {}, label = 'cc') {
  return moveOrder(as(CUSTOMER_UID), {
    id,
    entryLabel: label,
    patch: {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
      cancellation: { reason: 'customerRequest' },
      ...change,
    },
    entry: logEntry({
      from: 'pending',
      to: 'cancelled',
      byUid: CUSTOMER_UID,
      byRole: 'customer',
      reason: 'customerRequest',
    }),
  });
}

/** A driver moving `id` from `from` to `to`, stamping `stamp`. */
function driverStep(
  uid: string,
  id: string,
  from: string,
  to: string,
  patch: Record<string, unknown>,
  d = A,
) {
  return moveOrder(as(uid), {
    d,
    id,
    patch: { status: to, ...patch },
    entry: logEntry({
      from,
      to,
      byUid: uid,
      byRole: 'driver',
      driverUid: uid,
    }),
  });
}

const deliver = (uid: string, id: string, payment: unknown, extra: Record<string, unknown> = {}) =>
  driverStep(uid, id, 'arrived', 'delivered', {
    deliveredAt: serverTimestamp(),
    payment,
    ...extra,
  });

const YAPE = { method: 'yape', amountCents: 10400 };
/** The motorcycle, which carries no helper. */
const MOTO = MOTO_COPY;

// ================================================================== 1. isolation A / B ====
describe('1. isolation: B reaches nothing of A', () => {
  beforeEach(async () => {
    await seedDoc(env, blockPath(A, CUSTOMER_UID), {
      orderId: DELIVERED,
      blockedBy: 'owner-a',
      blockedAt: PAST,
      reason: null,
    });
  });

  it.each(['owner-b', 'dispatcher-b', 'driver-b'])(
    '%s reads no order, contact, log, live order, block, shift or pointer of A',
    async (uid) => {
      const db = as(uid);
      for (const path of [
        orderPath(A, PENDING),
        orderPath(A, ASSIGNED),
        contactPath(A, ASSIGNED),
        entryPath(A, ASSIGNED, entryId('seeded')),
        livePath(A, CUSTOMER_UID),
        blockPath(A, CUSTOMER_UID),
        shiftPath(A, shiftOf('driver-a')),
        pointerPath(A, 'driver-a'),
      ]) {
        await assertFails(getDoc(doc(db, path)));
      }
    },
  );

  it('a driver of B on its approved shift does not list the pending orders of A', async () => {
    const pending = query(
      collection(as('driver-b'), `distributors/${A}/orders`),
      where('status', '==', 'pending'),
      limit(10),
    );
    await assertFails(getDocs(pending));
    // Control: its own distributor answers.
    await assertSucceeds(
      getDocs(
        query(
          collection(as('driver-b'), `distributors/${B}/orders`),
          where('status', '==', 'pending'),
          limit(10),
        ),
      ),
    );
  });

  it('the owner of B cannot give an order of A to a driver of B', async () => {
    await assertFails(
      moveOrder(as('owner-b'), {
        id: PENDING,
        patch: {
          status: 'assigned',
          driverUid: 'driver-b',
          shiftId: shiftOf('driver-b'),
          assignedAt: serverTimestamp(),
        },
        entry: logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'owner-b',
          byRole: 'owner',
          driverUid: 'driver-b',
        }),
        shift: shiftOf('driver-b'),
      }),
    );
  });

  // Orders filtered to the caller's own customerUid are the one exception (PLAN 10.2b-a, download
  // my data: my-orders-group.rules.test.ts); filtered to someone else they stay refused.
  it.each([
    ['orders', 'owner-b', 'customerUid', CUSTOMER_UID],
    ['orderContacts', CUSTOMER_UID, 'customerUid', CUSTOMER_UID],
    ['history', 'owner-a', 'byUid', 'owner-a'],
    ['liveOrders', CUSTOMER_UID, 'orderId', PENDING],
    ['blockedCustomers', 'owner-a', 'blockedBy', 'owner-a'],
    ['shifts', 'driver-a', 'driverUid', 'driver-a'],
    ['driverShifts', 'owner-a', 'shiftId', shiftOf('driver-a')],
    ['stockMovements', 'owner-a', 'kind', 'shiftOut'],
  ])(
    'no collection-group query over %s, even filtered to the caller',
    async (group, uid, field, value) => {
      await assertFails(
        getDocs(query(collectionGroup(as(uid), group), where(field, '==', value), limit(10))),
      );
    },
  );
});

// ==================================================================== 2. escalation ====
describe('2. escalation: nobody gives itself a role, a switch or an order', () => {
  it('a driver cannot make itself dispatcher, nor a switched-off driver switch itself on', async () => {
    await assertFails(
      updateDoc(doc(as('driver-a'), `distributors/${A}/members/driver-a`), {
        role: 'dispatcher',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as(INACTIVE_DRIVER), `distributors/${A}/members/${INACTIVE_DRIVER}`), {
        active: true,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('a customer cannot create its own member, as driver or dispatcher', async () => {
    for (const role of ['driver', 'dispatcher'] as const) {
      await assertFails(
        setDoc(
          doc(as(CUSTOMER_UID), `distributors/${A}/members/${CUSTOMER_UID}`),
          memberDoc(A, CUSTOMER_UID, role),
        ),
      );
    }
  });

  it('nobody reads or writes the launch switch from the app, a platform admin included', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'admin']) {
      await assertFails(getDoc(doc(as(uid), LAUNCH_PATH)));
      await assertFails(
        setDoc(doc(as(uid), LAUNCH_PATH), { ordersOpen: true, updatedAt: serverTimestamp() }),
      );
    }
    await assertFails(
      setDoc(doc(as(CUSTOMER_UID), `platformAdmins/${CUSTOMER_UID}`), { createdAt: PAST }),
    );
  });

  it.each([
    ['customerUid', { customerUid: OTHER_CUSTOMER }],
    ['driverUid', { driverUid: 'driver-a' }],
    ['shiftId', { shiftId: shiftOf('driver-a') }],
    ['createdBy', { createdBy: 'owner-a' }],
    ['origin', { origin: 'phone' }],
  ])('the office cannot rewrite %s while it cancels an order', async (_field, extra) => {
    await assertFails(
      moveOrder(as('owner-a'), {
        id: PENDING,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'duplicate' },
          ...extra,
        },
        entry: logEntry({
          from: 'pending',
          to: 'cancelled',
          byUid: 'owner-a',
          byRole: 'owner',
          reason: 'duplicate',
        }),
      }),
    );
  });

  it('an app order cannot be placed for another account, nor as a phone order by a customer', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('forOther'),
        order: newOrder(CUSTOMER_UID, { customerUid: OTHER_CUSTOMER }),
      }),
    );
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('fakePhone'),
        order: phoneOrder(CUSTOMER_UID),
        byRole: 'customer',
      }),
    );
  });
});

// ============================================================== 3. order transitions ====
describe('3. order transitions outside the table', () => {
  it('control: the driver delivers an arrived order with its payment', async () => {
    await assertSucceeds(deliver('driver-a', ARRIVED, YAPE));
  });

  it('a driver cannot jump to delivered or arrived', async () => {
    await assertFails(
      driverStep('driver-a', ASSIGNED, 'assigned', 'delivered', {
        deliveredAt: serverTimestamp(),
        payment: YAPE,
      }),
    );
    await assertFails(
      driverStep('driver-a', ASSIGNED, 'assigned', 'arrived', { arrivedAt: serverTimestamp() }),
    );
    await assertFails(
      driverStep('driver-a', ON_THE_WAY, 'onTheWay', 'delivered', {
        deliveredAt: serverTimestamp(),
        payment: YAPE,
      }),
    );
  });

  it.each([
    ['without a payment', null],
    ['for less than the total', { method: 'yape', amountCents: 10399 }],
    ['in an unknown method', { method: 'card', amountCents: 10400 }],
    ['with a field more', { method: 'plin', amountCents: 10400, ref: 'x' }],
    [
      'in cash, handing over less',
      { method: 'cash', amountCents: 10400, paidWithCents: 10000, changeCents: -400 },
    ],
    [
      'in cash, with a wrong change',
      { method: 'cash', amountCents: 10400, paidWithCents: 20000, changeCents: 0 },
    ],
    ['as a string amount', { method: 'yape', amountCents: '10400' }],
  ])('a driver cannot deliver %s', async (_case, payment) => {
    await assertFails(deliver('driver-a', ARRIVED, payment));
  });

  it('a driver cannot deliver with a back-dated timestamp, nor change the total with it', async () => {
    await assertFails(
      driverStep('driver-a', ARRIVED, 'arrived', 'delivered', { deliveredAt: PAST, payment: YAPE }),
    );
    await assertFails(
      deliver('driver-a', ARRIVED, { method: 'yape', amountCents: 100 }, { totalCents: 100 }),
    );
  });

  it('another driver, of A or of B, cannot move an order that is not its own', async () => {
    await assertFails(
      driverStep(OTHER_DRIVER, ASSIGNED, 'assigned', 'onTheWay', { onTheWayAt: serverTimestamp() }),
    );
    await assertFails(
      driverStep('driver-b', ASSIGNED, 'assigned', 'onTheWay', { onTheWayAt: serverTimestamp() }),
    );
  });

  it('the customer cannot cancel once the order left pending', async () => {
    for (const id of [ASSIGNED, ON_THE_WAY, ARRIVED]) {
      await assertFails(customerCancels(id));
    }
  });

  it('the customer cannot cancel the pending order of another account', async () => {
    await assertFails(
      moveOrder(as(OTHER_CUSTOMER), {
        id: PENDING,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'customerRequest' },
        },
        entry: logEntry({
          from: 'pending',
          to: 'cancelled',
          byUid: OTHER_CUSTOMER,
          byRole: 'customer',
          reason: 'customerRequest',
        }),
      }),
    );
  });

  it('the customer cancels its pending order only with its own reason', async () => {
    await assertFails(customerCancels(PENDING, { cancellation: { reason: 'outOfStock' } }));
  });

  it('a driver cannot cancel, even the order it carries', async () => {
    await assertFails(
      moveOrder(as('driver-a'), {
        id: ASSIGNED,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'customerUnreachable' },
        },
        entry: logEntry({
          from: 'assigned',
          to: 'cancelled',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
          reason: 'customerUnreachable',
        }),
      }),
    );
  });

  it('the office cannot revive a delivered or cancelled order', async () => {
    await assertFails(
      moveOrder(as('owner-a'), {
        id: DELIVERED,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'duplicate' },
        },
        entry: logEntry({
          from: 'delivered',
          to: 'cancelled',
          byUid: 'owner-a',
          byRole: 'owner',
          driverUid: 'driver-a',
          reason: 'duplicate',
        }),
      }),
    );
    await assertFails(
      moveOrder(as('owner-a'), {
        id: CANCELLED,
        patch: { status: 'pending' },
        entry: logEntry({ from: 'cancelled', to: 'pending', byUid: 'owner-a', byRole: 'owner' }),
      }),
    );
  });

  it('the office cannot take a driver off an order already on the way', async () => {
    await assertFails(
      moveOrder(as('owner-a'), {
        id: ON_THE_WAY,
        patch: { status: 'pending', driverUid: null, shiftId: null, assignedAt: null },
        entry: logEntry({
          from: 'onTheWay',
          to: 'pending',
          byUid: 'owner-a',
          byRole: 'owner',
          previousDriverUid: 'driver-a',
          note: 'Se demora',
        }),
      }),
    );
  });

  it('nobody deletes an order or rewrites its log', async () => {
    await assertFails(deleteDoc(doc(as('owner-a'), orderPath(A, DELIVERED))));
    await assertFails(
      updateDoc(doc(as('owner-a'), entryPath(A, DELIVERED, entryId('seeded'))), { note: 'x' }),
    );
    await assertFails(deleteDoc(doc(as('owner-a'), entryPath(A, DELIVERED, entryId('seeded')))));
  });

  it('a log entry cannot ride along a rating to say something else happened', async () => {
    const extra = entryId('rideAlong');
    const db = as(CUSTOMER_UID);
    const batch = writeBatch(db);
    batch.set(doc(db, ratingPath(A, DELIVERED)), newRating({ score: 5 }));
    batch.update(doc(db, orderPath(A, DELIVERED)), {
      updatedAt: serverTimestamp(),
      lastEntryId: extra,
    });
    batch.set(
      doc(db, entryPath(A, DELIVERED, extra)),
      logEntry({ from: 'delivered', to: 'delivered', byUid: CUSTOMER_UID, driverUid: 'driver-a' }),
    );
    await assertFails(batch.commit());
  });
});

// ======================================================================== 4. prices ====
describe('4. prices, lines, total and currency', () => {
  const placeApp = (change: Record<string, unknown>, id = orderId('price')) =>
    placeOrder(as(CUSTOMER_UID), { id, order: newOrder(CUSTOMER_UID, change) });

  it('control: an app order at the catalogue price', async () => {
    await assertSucceeds(placeApp({}));
  });

  it.each([
    ['another currency', { currency: 'USD' }],
    ['a total one cent short', { totalCents: 10399 }],
    ['a total as a decimal', { totalCents: 10400.5 }],
    ['no lines', { lines: [], totalCents: 0 }],
    ['a quantity of zero', { lines: [line({ quantity: 0 })], totalCents: 0 }],
    ['a negative quantity', { lines: [line({ quantity: -1 })], totalCents: -5200 }],
    ['a fractional quantity', { lines: [line({ quantity: 1.5 })], totalCents: 7800 }],
    ['a lower unit price', { lines: [line({ unitPriceCents: 100 })], totalCents: 200 }],
    [
      'a lower list price',
      { lines: [line({ listPriceCents: 100, unitPriceCents: 100 })], totalCents: 200 },
    ],
    [
      'a discount',
      { lines: [line({ unitPriceCents: 5000, discountCents: 200 })], totalCents: 10000 },
    ],
    ['a promotion', { lines: [line({ promotionId: 'o00' })] }],
    [
      'a full cylinder the catalogue does not sell',
      {
        lines: [
          line({
            productId: 'p01',
            saleMode: 'full',
            brand: 'Marca Uno',
            name: 'Balón 45 kg',
            weightKg: 45,
            listPriceCents: 21000,
            unitPriceCents: 21000,
            quantity: 1,
          }),
        ],
        totalCents: 21000,
      },
    ],
    ['a product off sale', { lines: [line({ productId: 'p02', quantity: 1 })], totalCents: 5200 }],
    [
      'a product that does not exist',
      { lines: [line({ productId: 'p29', quantity: 1 })], totalCents: 5200 },
    ],
    ['a made-up sale mode', { lines: [line({ saleMode: 'refillPrice' })] }],
    ['a renamed product', { lines: [line({ name: 'Balón 15 kg' })] }],
    ['a line with a field more', { lines: [{ ...line(), note: 'x' }] }],
    [
      'more cylinders than the distributor allows',
      { lines: [line({ quantity: 4 })], totalCents: 20800 },
    ],
    [
      'the cap split over two lines',
      { lines: [line({ quantity: 2 }), line({ quantity: 2 })], totalCents: 20800 },
    ],
    [
      'seven lines',
      { lines: Array.from({ length: 7 }, () => line({ quantity: 1 })), totalCents: 36400 },
    ],
  ])('refuses an app order with %s', async (_case, change) => {
    await assertFails(placeApp(change));
  });

  it('refuses a phone order of more than 99 cylinders', async () => {
    await assertFails(
      placeOrder(as('owner-a'), {
        id: orderId('bigPhone'),
        order: phoneOrder('owner-a', { lines: [line({ quantity: 100 })], totalCents: 520000 }),
      }),
    );
  });

  it('nobody changes lines, total or currency after creation, whatever the change it rides on', async () => {
    const cheaper = {
      totalCents: 100,
      lines: [line({ quantity: 1, unitPriceCents: 100 })],
      currency: 'USD',
    };
    for (const [field, value] of Object.entries(cheaper)) {
      // The customer, alone or while it rates (the rating is another document since 2026-12-13).
      await assertFails(
        updateDoc(doc(as(CUSTOMER_UID), orderPath(A, DELIVERED)), {
          updatedAt: serverTimestamp(),
          [field]: value,
        }),
      );
      const customerDb = as(CUSTOMER_UID);
      const riding = writeBatch(customerDb);
      riding.set(doc(customerDb, ratingPath(A, DELIVERED)), newRating());
      riding.update(doc(customerDb, orderPath(A, DELIVERED)), {
        updatedAt: serverTimestamp(),
        [field]: value,
      });
      await assertFails(riding.commit());
      // The driver, while it moves the order on.
      await assertFails(
        driverStep('driver-a', ASSIGNED, 'assigned', 'onTheWay', {
          onTheWayAt: serverTimestamp(),
          [field]: value,
        }),
      );
      // The office, while it cancels.
      await assertFails(
        moveOrder(as('owner-a'), {
          id: PENDING,
          patch: {
            status: 'cancelled',
            cancelledAt: serverTimestamp(),
            cancellation: { reason: 'duplicate' },
            [field]: value,
          },
          entry: logEntry({
            from: 'pending',
            to: 'cancelled',
            byUid: 'owner-a',
            byRole: 'owner',
            reason: 'duplicate',
          }),
        }),
      );
    }
  });
});

// ========================================================================== 5. races ====
describe('5. races: exactly one wins', () => {
  const winners = (results: PromiseSettledResult<unknown>[]) =>
    results.filter((r) => r.status === 'fulfilled').length;

  it('two drivers accepting the same order at once', async () => {
    const results = await Promise.allSettled([
      accept('driver-a', PENDING, 'raceA'),
      accept(OTHER_DRIVER, PENDING, 'raceB'),
    ]);
    expect(winners(results)).toBe(1);
  });

  it('one driver accepting two orders at once', async () => {
    const results = await Promise.allSettled([
      accept(OTHER_DRIVER, PENDING, 'twoA'),
      accept(OTHER_DRIVER, PENDING_2, 'twoB'),
    ]);
    expect(winners(results)).toBe(1);
  });

  it('a driver accepting while the customer cancels', async () => {
    const results = await Promise.allSettled([
      accept(OTHER_DRIVER, PENDING, 'raceAcc'),
      customerCancels(PENDING, {}, 'raceCan'),
    ]);
    expect(winners(results)).toBe(1);
  });

  it('a customer placing two app orders at once', async () => {
    const results = await Promise.allSettled([
      placeOrder(as(OTHER_CUSTOMER), { id: orderId('twin1'), order: newOrder(OTHER_CUSTOMER) }),
      placeOrder(as(OTHER_CUSTOMER), { id: orderId('twin2'), order: newOrder(OTHER_CUSTOMER) }),
    ]);
    expect(winners(results)).toBe(1);
  });

  it('two drivers accepting the same order in one batch, or one driver two orders in one batch', async () => {
    // One driver, two orders, one shift write: the shift names only one of them.
    const db = as(OTHER_DRIVER);
    const batch = writeBatch(db);
    for (const [id, label] of [
      [PENDING, 'bat1'],
      [PENDING_2, 'bat2'],
    ] as const) {
      const entry = entryId(label);
      batch.update(doc(db, orderPath(A, id)), {
        status: 'assigned',
        driverUid: OTHER_DRIVER,
        shiftId: shiftOf(OTHER_DRIVER),
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastEntryId: entry,
      });
      batch.set(
        doc(db, entryPath(A, id, entry)),
        logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: OTHER_DRIVER,
          byRole: 'driver',
          driverUid: OTHER_DRIVER,
        }),
      );
    }
    batch.update(doc(db, shiftPath(A, shiftOf(OTHER_DRIVER))), {
      currentOrderId: PENDING,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('the owner and the dispatcher approving the same shift at once', async () => {
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('driver-a3', { createdAt: PAST, updatedAt: PAST }),
    );
    const results = await Promise.allSettled([
      approveShift(as('owner-a'), { id: REQUESTED_SHIFT, load: { p00: 2 } }),
      approveShift(as('dispatcher-a'), {
        id: REQUESTED_SHIFT,
        load: { p00: 2 },
        authorUid: 'dispatcher-a',
      }),
    ]);
    expect(winners(results)).toBe(1);
    let full: unknown;
    await env.withSecurityRulesDisabled(async (context) => {
      full = (await getDoc(doc(context.firestore(), plantStockPath(A, 'p00')))).get('full');
    });
    expect(full).toBe(38);
  });
});

// ===================================================== 6. shifts and taking an order ====
describe('6. shifts and taking an order', () => {
  it('control: a free driver on its approved shift accepts', async () => {
    await assertSucceeds(accept(OTHER_DRIVER, PENDING));
  });

  it('a driver carrying an arrived order is not free', async () => {
    await seedShiftOf(env, 'driver-a', { currentOrderId: ARRIVED });
    await assertFails(accept('driver-a', PENDING));
  });

  it('a driver cannot point its shift at a path that is not an order to free itself', async () => {
    await seedShiftOf(env, 'driver-a', { currentOrderId: ARRIVED });
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, shiftOf('driver-a'))), {
        currentOrderId: `${ARRIVED}/history/${entryId('seeded')}`,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, shiftOf('driver-a'))), {
        currentOrderId: null,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('a dispatcher cannot assign an order to itself, even with a shift in its name', async () => {
    await assertFails(
      moveOrder(as('dispatcher-a'), {
        id: PENDING,
        patch: {
          status: 'assigned',
          driverUid: 'dispatcher-a',
          shiftId: shiftOf('dispatcher-a'),
          assignedAt: serverTimestamp(),
        },
        entry: logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'dispatcher-a',
          byRole: 'dispatcher',
          driverUid: 'dispatcher-a',
        }),
        shift: shiftOf('dispatcher-a'),
      }),
    );
  });

  it('a driver cannot open a shift for another driver, nor approve or reshape its own', async () => {
    // driver-a4 has no shift: the shift it writes names driver-a3, the pointer its own.
    await assertFails(
      openShift(as('driver-a4'), {
        id: shiftId('ForOther'),
        driverUid: 'driver-a4',
        shift: newShift('driver-a3'),
      }),
    );
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('driver-a3', { createdAt: PAST, updatedAt: PAST }),
    );
    await assertFails(
      approveShift(as('driver-a3'), {
        id: REQUESTED_SHIFT,
        load: { p00: 2 },
        authorUid: 'driver-a3',
      }),
    );
    await assertFails(
      updateDoc(doc(as('driver-a3'), shiftPath(A, REQUESTED_SHIFT)), {
        declaredLoad: { p00: 1 },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, shiftOf('driver-a'))), {
        approvedLoad: { p00: 20 },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  // Pausing its own shift is allowed since PLAN 5.3 (user 2026-12-15): shift-lifecycle tests.
  it('a driver cannot close, settle or reopen its approved shift', async () => {
    for (const status of ['closed', 'closing', 'requested']) {
      await assertFails(
        updateDoc(doc(as('driver-a'), shiftPath(A, shiftOf('driver-a'))), {
          status,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });

  it('a driver with an approved shift cannot open a second one, nor move its pointer away', async () => {
    await assertFails(openShift(as('driver-a'), { id: shiftId('Second') }));
    await assertFails(
      setDoc(doc(as('driver-a'), pointerPath(A, 'driver-a')), {
        shiftId: shiftId('Nowhere'),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  // A member that opened its shift as a driver and is now a dispatcher or an owner (an owner
  // changed its role while the shift waited) never decides that same shift (glp-domain §2: the
  // driver never approves its own departure). Found by rules-breaker on 2026-12-05.
  const rejectShift = (uid: string) =>
    updateDoc(doc(as(uid), shiftPath(A, REQUESTED_SHIFT)), {
      status: 'rejected',
      rejectionNote: 'Falta un balón',
      decidedBy: uid,
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

  it.each(['dispatcher-a', 'owner-a'])(
    '%s cannot approve nor reject the shift it opened itself, after a change of role',
    async (uid) => {
      await seedShift(env, REQUESTED_SHIFT, newShift(uid, { createdAt: PAST, updatedAt: PAST }));
      await assertFails(
        approveShift(as(uid), { id: REQUESTED_SHIFT, load: { p00: 2 }, authorUid: uid }),
      );
      await assertFails(rejectShift(uid));
    },
  );

  it('control: another member of the office decides that shift', async () => {
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('dispatcher-a', { createdAt: PAST, updatedAt: PAST }),
    );
    await assertSucceeds(
      approveShift(as('owner-a'), { id: REQUESTED_SHIFT, load: { p00: 2 }, authorUid: 'owner-a' }),
    );
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('owner-a', { createdAt: PAST, updatedAt: PAST }),
    );
    await assertSucceeds(rejectShift('dispatcher-a'));
  });

  // With the check on the driver of the shift, only this case tells the role apart (T36).
  it('a driver cannot approve nor reject the shift of another driver', async () => {
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('driver-a3', { createdAt: PAST, updatedAt: PAST }),
    );
    await assertFails(
      approveShift(as('driver-a4'), {
        id: REQUESTED_SHIFT,
        load: { p00: 2 },
        authorUid: 'driver-a4',
      }),
    );
    await assertFails(rejectShift('driver-a4'));
  });
});

// ======================================================================== 7. stock ====
describe('7. plant stock when a shift is approved', () => {
  beforeEach(async () => {
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('driver-a3', { createdAt: PAST, updatedAt: PAST }),
    );
  });

  const approve = (approval: Partial<Parameters<typeof approveShift>[1]> = {}) =>
    approveShift(as('owner-a'), { id: REQUESTED_SHIFT, ...approval });

  it('control: approved with its departures', async () => {
    await assertSucceeds(approve());
  });

  it('refuses approving without taking a product out of the plant', async () => {
    await assertFails(approve({ skip: ['p01'] }));
    await assertFails(approve({ keepStock: ['p01'] }));
  });

  it('refuses taking out less than what is approved', async () => {
    await assertFails(approve({ moved: { p00: 1 } }));
  });

  it('refuses a departure that also moves the empties', async () => {
    await assertFails(approve({ stock: { empty: 0 } }));
  });

  it('refuses more than the plant holds: never below zero', async () => {
    await assertFails(approve({ load: { p01: 6 } }));
  });

  it('refuses a product of the catalogue that never had stock', async () => {
    await assertFails(approve({ load: { p05: 1 } }));
  });

  it('refuses more than the copy of the vehicle carries', async () => {
    await assertFails(approve({ load: { p00: 21 } }));
  });

  it('refuses a departure for a product outside the approved load', async () => {
    const db = as('owner-a');
    const batch = writeBatch(db);
    const extra = departureIdOf(REQUESTED_SHIFT, 'p01');
    batch.set(doc(db, plantStockPath(A, 'p01')), {
      full: 4,
      empty: 0,
      lastMovementId: extra,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, extra)), {
      kind: 'shiftOut',
      productId: 'p01',
      reason: 'departure',
      note: null,
      shiftId: REQUESTED_SHIFT,
      fullDelta: -1,
      emptyDelta: 0,
      fullAfter: 4,
      emptyAfter: 0,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    // The approval itself, of p00 only.
    const departure = departureIdOf(REQUESTED_SHIFT, 'p00');
    batch.update(doc(db, shiftPath(A, REQUESTED_SHIFT)), {
      status: 'approved',
      approvedLoad: { p00: 2 },
      decidedBy: 'owner-a',
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 38,
      empty: 12,
      lastMovementId: departure,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, departure)), {
      kind: 'shiftOut',
      productId: 'p00',
      reason: 'departure',
      note: null,
      shiftId: REQUESTED_SHIFT,
      fullDelta: -2,
      emptyDelta: 0,
      fullAfter: 38,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('refuses a departure under an invented id, or an adjustment under the id of a departure', async () => {
    await assertFails(approve({ movement: { shiftId: shiftOf('driver-a') } }));
    const db = as('owner-a');
    const batch = writeBatch(db);
    const fakeId = departureIdOf(REQUESTED_SHIFT, 'p00');
    batch.set(doc(db, plantStockPath(A, 'p00')), {
      full: 60,
      empty: 12,
      lastMovementId: fakeId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, fakeId)), {
      kind: 'adjustment',
      productId: 'p00',
      reason: 'supplier',
      note: null,
      fullDelta: 20,
      emptyDelta: 0,
      fullAfter: 60,
      emptyAfter: 12,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('approves once: a second approval, or a later departure, is refused', async () => {
    await assertSucceeds(approve({ load: { p00: 2 } }));
    await assertFails(approve({ load: { p00: 2 }, before: { p00: 38 } }));
    await assertFails(
      updateDoc(doc(as('owner-a'), shiftPath(A, REQUESTED_SHIFT)), {
        approvedLoad: { p00: 1 },
        updatedAt: serverTimestamp(),
      }),
    );
    // A departure of a product the approval did not take, written afterwards.
    const late = departureIdOf(REQUESTED_SHIFT, 'p01');
    const db = as('owner-a');
    const batch = writeBatch(db);
    batch.set(doc(db, plantStockPath(A, 'p01')), {
      full: 4,
      empty: 0,
      lastMovementId: late,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, movementPath(A, late)), {
      kind: 'shiftOut',
      productId: 'p01',
      reason: 'departure',
      note: null,
      shiftId: REQUESTED_SHIFT,
      fullDelta: -1,
      emptyDelta: 0,
      fullAfter: 4,
      emptyAfter: 0,
      authorUid: 'owner-a',
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('a driver neither reads nor moves the plant stock', async () => {
    await assertFails(getDoc(doc(as('driver-a'), plantStockPath(A, 'p00'))));
    await assertFails(
      getDocs(query(collection(as('driver-a'), `distributors/${A}/stockMovements`), limit(10))),
    );
  });
});

// ====================================================== 8. contact and log reading ====
describe('8. who reads the contact and the log', () => {
  const readsContactAndLog = async (uid: string, id: string) => {
    const db = as(uid);
    await assertFails(getDoc(doc(db, contactPath(A, id))));
    await assertFails(getDoc(doc(db, entryPath(A, id, entryId('seeded')))));
    await assertFails(
      getDocs(query(collection(db, `distributors/${A}/orders/${id}/history`), limit(10))),
    );
  };

  it('control: the driver carrying the order reads them', async () => {
    await assertSucceeds(getDoc(doc(as('driver-a'), contactPath(A, ASSIGNED))));
    await assertSucceeds(getDoc(doc(as('driver-a'), entryPath(A, ASSIGNED, entryId('seeded')))));
  });

  it('a driver on its approved shift does not read them while the order is pending', async () => {
    await readsContactAndLog(OTHER_DRIVER, PENDING);
  });

  it('the driver loses them once delivered, cancelled or reassigned', async () => {
    await readsContactAndLog('driver-a', DELIVERED);
    await readsContactAndLog('driver-a', REASSIGNED);
    await seedOrder(env, orderId('canAfter'), storedOrder('cancelled', { driverUid: 'driver-a' }));
    await readsContactAndLog('driver-a', orderId('canAfter'));
  });

  it('a switched-off driver loses them even while the order still names it', async () => {
    await seedOrder(
      env,
      orderId('offDrv'),
      storedOrder('assigned', { driverUid: INACTIVE_DRIVER, shiftId: shiftOf(INACTIVE_DRIVER) }),
    );
    await readsContactAndLog(INACTIVE_DRIVER, orderId('offDrv'));
  });

  it('another customer, a driver of B and an account with no role read none', async () => {
    await readsContactAndLog(OTHER_CUSTOMER, PENDING);
    await readsContactAndLog('driver-b', ASSIGNED);
    await readsContactAndLog('owner-b', ASSIGNED);
  });

  it('a driver cannot list the contacts, not even filtered to its orders', async () => {
    await assertFails(
      getDocs(query(collection(as('driver-a'), `distributors/${A}/orderContacts`), limit(10))),
    );
  });

  it('a customer lists only its own contacts', async () => {
    await assertFails(
      getDocs(query(collection(as(OTHER_CUSTOMER), `distributors/${A}/orderContacts`), limit(10))),
    );
    await assertFails(
      getDocs(
        query(
          collection(as(OTHER_CUSTOMER), `distributors/${A}/orderContacts`),
          where('customerUid', '==', CUSTOMER_UID),
          limit(10),
        ),
      ),
    );
  });

  it('nobody rewrites a contact, not even the office', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), contactPath(A, PENDING)), { customerPhone: '900000009' }),
    );
    await assertFails(
      setDoc(doc(as(CUSTOMER_UID), contactPath(A, PENDING)), newContact(CUSTOMER_UID)),
    );
  });
});

// ================================================================= 9. launch switch ====
describe('9. the launch switch closed', () => {
  beforeEach(async () => {
    await seedDoc(env, LAUNCH_PATH, { ordersOpen: false, updatedAt: PAST });
  });

  it('refuses an app order, also replacing a finished live order or placed by staff', async () => {
    await seedDoc(env, livePath(A, CUSTOMER_UID), { orderId: DELIVERED, updatedAt: PAST });
    await assertFails(
      placeOrder(as(CUSTOMER_UID), { id: orderId('closed1'), order: newOrder(CUSTOMER_UID) }),
    );
    await assertFails(
      placeOrder(as('owner-a'), { id: orderId('closed2'), order: newOrder('owner-a') }),
    );
  });

  it('refuses an app order dressed as a phone order', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('closed3'),
        order: newOrder(CUSTOMER_UID, { origin: 'phone' }),
      }),
    );
  });
});

// ============================================================== 10. blocked accounts ====
describe('10. a blocked account', () => {
  beforeEach(async () => {
    await seedDoc(env, blockPath(A, CUSTOMER_UID), {
      orderId: DELIVERED,
      blockedBy: 'owner-a',
      blockedAt: PAST,
      reason: 'Nunca recibió',
    });
    await seedDoc(env, livePath(A, CUSTOMER_UID), { orderId: DELIVERED, updatedAt: PAST });
  });

  it('places no app order: replacing its finished live order, two at once, or with another contact', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), { id: orderId('blk1'), order: newOrder(CUSTOMER_UID) }),
    );
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('blk2'),
        order: newOrder(CUSTOMER_UID),
        contact: newContact(OTHER_CUSTOMER),
      }),
    );
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('blk3'),
        order: newOrder(CUSTOMER_UID),
        contact: newContact(null),
      }),
    );
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('blk4'),
        order: phoneOrder(CUSTOMER_UID),
        byRole: 'customer',
      }),
    );
  });

  it('places no app order through the live order of another account', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('blk5'),
        order: newOrder(CUSTOMER_UID),
        live: null,
      }),
    );
    const db = as(CUSTOMER_UID);
    const batch = writeBatch(db);
    const id = orderId('blk6');
    const entry = entryId('blk6c');
    batch.set(doc(db, orderPath(A, id)), { lastEntryId: entry, ...newOrder(CUSTOMER_UID) });
    batch.set(doc(db, contactPath(A, id)), newContact(CUSTOMER_UID));
    batch.set(doc(db, entryPath(A, id, entry)), logEntry());
    batch.set(doc(db, livePath(A, OTHER_CUSTOMER)), { orderId: id, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
  });

  it('cannot lift, read or rewrite its own block', async () => {
    const db = as(CUSTOMER_UID);
    await assertFails(deleteDoc(doc(db, blockPath(A, CUSTOMER_UID))));
    await assertFails(getDoc(doc(db, blockPath(A, CUSTOMER_UID))));
    await assertFails(updateDoc(doc(db, blockPath(A, CUSTOMER_UID)), { orderId: PENDING }));
  });

  it('a driver neither reads nor lists the blocks', async () => {
    await assertFails(getDoc(doc(as('driver-a'), blockPath(A, CUSTOMER_UID))));
    await assertFails(
      getDocs(query(collection(as('driver-a'), `distributors/${A}/blockedCustomers`), limit(10))),
    );
  });

  it('the office cannot rewrite the block, nor lift it while read-only', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), blockPath(A, CUSTOMER_UID)), { reason: 'Otra razón' }),
    );
    await seedDoc(env, blockPath(SUSPENDED, CUSTOMER_UID), {
      orderId: DELIVERED,
      blockedBy: 'owner-suspended',
      blockedAt: PAST,
      reason: null,
    });
    await assertFails(deleteDoc(doc(as('owner-suspended'), blockPath(SUSPENDED, CUSTOMER_UID))));
  });
});

describe('10b. blocking an account', () => {
  const block = (
    by: string,
    change: Record<string, unknown> = {},
    d = A,
    uid: string = CUSTOMER_UID,
  ) =>
    setDoc(doc(as(by), blockPath(d, uid)), {
      orderId: DELIVERED,
      blockedBy: by,
      blockedAt: serverTimestamp(),
      reason: null,
      ...change,
    });

  it('control: the dispatcher blocks from an app order of that account', async () => {
    await assertSucceeds(block('dispatcher-a'));
  });

  it.each([
    ['without an order', { orderId: orderId('nothing') }, CUSTOMER_UID],
    ['from a phone order', { orderId: PHONE }, CUSTOMER_UID],
    ['from an order of another account', { orderId: PENDING }, OTHER_CUSTOMER],
    ['in the name of someone else', { blockedBy: 'owner-a' }, CUSTOMER_UID],
    ['dated in the past', { blockedAt: PAST }, CUSTOMER_UID],
    ['with a field more', { customerName: 'C. Persona' }, CUSTOMER_UID],
    ['with a reason past the cap', { reason: 'x'.repeat(201) }, CUSTOMER_UID],
    ['with an invisible reason', { reason: '​' }, CUSTOMER_UID],
    ['with an order id that is a path', { orderId: `${DELIVERED}/history/x` }, CUSTOMER_UID],
  ])('refuses blocking %s', async (_case, change, uid) => {
    await assertFails(block('dispatcher-a', change, A, uid));
  });

  it('refuses a driver, a customer and the office of B', async () => {
    await assertFails(block('driver-a'));
    await assertFails(block(OTHER_CUSTOMER));
    await assertFails(block('owner-b', {}, A));
    // Naming the order of A from B: B has no such order.
    await assertFails(block('owner-b', { orderId: PENDING }, B));
  });

  it('refuses a list without a limit or past 50', async () => {
    const blocks = collection(as('owner-a'), `distributors/${A}/blockedCustomers`);
    await assertFails(getDocs(blocks));
    await assertFails(getDocs(query(blocks, limit(51))));
  });
});

// ======================================================================= 11. quota ====
describe('11. quota: no list without a limit or a filter', () => {
  const orders = (uid: string) => collection(as(uid), `distributors/${A}/orders`);

  it('the office lists orders only with a limit up to 50', async () => {
    await assertFails(getDocs(orders('owner-a')));
    await assertFails(getDocs(query(orders('owner-a'), limit(51))));
    await assertSucceeds(getDocs(query(orders('owner-a'), limit(50))));
  });

  it('a customer lists only with its own filter, a driver only its own or the pending', async () => {
    await assertFails(getDocs(query(orders(CUSTOMER_UID), limit(10))));
    await assertFails(
      getDocs(query(orders(CUSTOMER_UID), where('customerUid', '==', OTHER_CUSTOMER), limit(10))),
    );
    await assertFails(getDocs(query(orders('driver-a'), limit(10))));
    await assertFails(
      getDocs(query(orders('driver-a'), where('status', 'in', ['pending', 'assigned']), limit(10))),
    );
    await assertFails(getDocs(query(orders('driver-a'), where('driverUid', '==', 'driver-a'))));
  });

  it('contacts, log, shifts and blocks need a limit; live orders and pointers are never listed', async () => {
    await assertFails(getDocs(collection(as('owner-a'), `distributors/${A}/orderContacts`)));
    await assertFails(
      getDocs(collection(as('owner-a'), `distributors/${A}/orders/${PENDING}/history`)),
    );
    await assertFails(getDocs(collection(as('owner-a'), `distributors/${A}/shifts`)));
    await assertFails(
      getDocs(query(collection(as(CUSTOMER_UID), `distributors/${A}/liveOrders`), limit(1))),
    );
    await assertFails(
      getDocs(query(collection(as('owner-a'), `distributors/${A}/driverShifts`), limit(1))),
    );
  });
});

// ================================================================== 12. read-only ====
describe('12. a read-only distributor (suspended or trial over)', () => {
  beforeEach(async () => {
    await seedCatalog(env, SUSPENDED);
    await seedFleet(env, SUSPENDED);
    await seedShiftOf(env, 'driver-suspended', {}, SUSPENDED);
    await seedOrder(
      env,
      orderId('suspAsg'),
      storedOrder('assigned', {
        driverUid: 'driver-suspended',
        shiftId: shiftOf('driver-suspended'),
      }),
      SUSPENDED,
    );
    await seedOrder(
      env,
      orderId('suspArr'),
      storedOrder('arrived', {
        driverUid: 'driver-suspended',
        shiftId: shiftOf('driver-suspended'),
      }),
      SUSPENDED,
    );
    await seedOrder(env, orderId('suspPend'), storedOrder('pending'), SUSPENDED);
  });

  it('takes no app order nor phone order', async () => {
    for (const d of [SUSPENDED, EXPIRED]) {
      await assertFails(
        placeOrder(as(CUSTOMER_UID), { d, id: orderId('ro1'), order: newOrder(CUSTOMER_UID) }),
      );
    }
    await assertFails(
      placeOrder(as('owner-suspended'), {
        d: SUSPENDED,
        id: orderId('ro2'),
        order: phoneOrder('owner-suspended'),
      }),
    );
  });

  it('the driver neither moves nor delivers, nor accepts', async () => {
    await assertFails(
      driverStep(
        'driver-suspended',
        orderId('suspAsg'),
        'assigned',
        'onTheWay',
        { onTheWayAt: serverTimestamp() },
        SUSPENDED,
      ),
    );
    await assertFails(
      moveOrder(as('driver-suspended'), {
        d: SUSPENDED,
        id: orderId('suspArr'),
        patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: YAPE },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-suspended',
          byRole: 'driver',
          driverUid: 'driver-suspended',
        }),
      }),
    );
  });

  it('no shift is opened or approved', async () => {
    // A driver of the suspended distributor with no shift yet.
    await seedDoc(
      env,
      `distributors/${SUSPENDED}/members/driver-susp2`,
      memberDoc(SUSPENDED, 'driver-susp2', 'driver', { createdAt: PAST, updatedAt: PAST }),
    );
    await assertFails(
      openShift(as('driver-susp2'), {
        d: SUSPENDED,
        id: shiftId('RoOpen'),
        driverUid: 'driver-susp2',
        shift: newShift('driver-susp2'),
      }),
    );
    await seedShift(
      env,
      REQUESTED_SHIFT,
      newShift('driver-susp2', { createdAt: PAST, updatedAt: PAST }),
      SUSPENDED,
    );
    await assertFails(
      approveShift(as('owner-suspended'), {
        d: SUSPENDED,
        id: REQUESTED_SHIFT,
        authorUid: 'owner-suspended',
      }),
    );
  });
});

// ============================================================ 13. not a Google session ====
describe('13. a session that did not come through Google', () => {
  const hostile = (uid: string) => [
    verifiedThrough(env, uid, 'password'),
    verifiedThrough(env, uid, 'custom'),
    signedInAnonymously(env, uid),
  ];

  it('places no order, blocks nobody, reads no contact, shift or log', async () => {
    for (const db of hostile(CUSTOMER_UID)) {
      await assertFails(placeOrder(db, { id: orderId('ng1'), order: newOrder(CUSTOMER_UID) }));
      await assertFails(getDoc(doc(db, contactPath(A, PENDING))));
      await assertFails(getDoc(doc(db, livePath(A, CUSTOMER_UID))));
    }
    for (const db of hostile('owner-a')) {
      await assertFails(
        setDoc(doc(db, blockPath(A, CUSTOMER_UID)), {
          orderId: DELIVERED,
          blockedBy: 'owner-a',
          blockedAt: serverTimestamp(),
          reason: null,
        }),
      );
      await assertFails(getDocs(query(collection(db, `distributors/${A}/orders`), limit(10))));
      await assertFails(getDoc(doc(db, shiftPath(A, shiftOf('driver-a')))));
    }
    for (const db of hostile('driver-a')) {
      await assertFails(getDoc(doc(db, contactPath(A, ASSIGNED))));
      await assertFails(getDoc(doc(db, entryPath(A, ASSIGNED, entryId('seeded')))));
      await assertFails(getDoc(doc(db, pointerPath(A, 'driver-a'))));
    }
  });
});

// ======================================================================= 14. junk ====
describe('14. junk data', () => {
  const app = (placing: Partial<Parameters<typeof placeOrder>[1]>, id = orderId('junk')) =>
    placeOrder(as(CUSTOMER_UID), { id, order: newOrder(CUSTOMER_UID), ...placing });

  it.each([
    ['a field more', { vip: true }],
    ['a creation date in the past', { createdAt: PAST }],
    ['a status other than pending', { status: 'assigned' }],
    ['a driver already', { driverUid: 'driver-a' }],
    ['a rating already', { rating: 5 }],
    ['a promised time as text', { promisedMinutes: '10' }],
    ['outside coverage from the app', { outsideCoverage: true }],
  ])('refuses an app order with %s', async (_case, change) => {
    await assertFails(app({ order: newOrder(CUSTOMER_UID, change) }));
  });

  it.each([
    ['a field more', { extra: 1 }],
    ['a time in the past', { at: PAST }],
    ['another author', { byUid: OTHER_CUSTOMER }],
    ['a note on creation', { note: 'Hola' }],
    ['a role it does not hold', { byRole: 'owner' }],
  ])('refuses a creation entry with %s', async (_case, change) => {
    await assertFails(app({ entry: logEntry({ byUid: CUSTOMER_UID, ...change }) }));
  });

  it.each([
    ['a field more', { vip: true }],
    ['a name past the cap', { customerName: 'N'.repeat(81) }],
    ['an invisible name', { customerName: '‮' }],
    ['a phone that is not one', { customerPhone: '12345' }],
    ['a creation date in the past', { createdAt: PAST }],
  ])('refuses a contact with %s', async (_case, change) => {
    await assertFails(app({ contact: newContact(CUSTOMER_UID, change) }));
  });

  it('refuses a live order with a field more or an old date', async () => {
    await assertFails(
      app({ live: { orderId: orderId('junk'), updatedAt: serverTimestamp(), extra: 1 } }),
    );
    await assertFails(app({ live: { orderId: orderId('junk'), updatedAt: PAST } }));
  });

  it('refuses a shift with a field more, an old date or a helper on a motorcycle', async () => {
    const open = (uid: string, shift: Record<string, unknown>) =>
      openShift(as(uid), { id: shiftId(`Junk${uid.slice(-2)}`), driverUid: uid, shift });
    const junk = (change: Record<string, unknown>) =>
      open('driver-a4', newShift('driver-a4', change));
    // The helper h00 is free: the last shift it went out on is closed (PLAN 5.1).
    const done = shiftId('Done');
    await seedDoc(env, shiftPath(A, done), newShift('driver-a2', { status: 'closed' }));
    await seedDoc(env, helperPointerPath(A, 'h00'), { shiftId: done, updatedAt: PAST });
    await assertFails(junk({ extra: 1 }));
    await assertFails(junk({ soldLoad: { p00: 1 } }));
    await assertFails(junk({ endOdometerKm: 1300 }));
    await assertFails(junk({ lastDeliveredOrderId: shiftId('Order') }));
    await assertFails(junk({ createdAt: PAST }));
    await assertFails(junk({ vehicle: MOTO, declaredLoad: { p00: 1 } }));
    await assertFails(junk({ declaredLoad: { p00: 0 } }));
    await assertFails(junk({ declaredLoad: { x: 1 } }));
    await assertFails(junk({ declaredLoad: { p00: 21 } }));
    await assertFails(junk({ startOdometerKm: -1 }));
    await assertFails(junk({ driverName: 'Otro nombre' }));
    await assertFails(junk({ status: 'approved', approvedLoad: { p00: 6, p01: 2 } }));
    // Control: the same driver opens a well-formed one.
    await assertSucceeds(open('driver-a4', newShift('driver-a4')));
  });

  it('refuses a rating out of range, as text, twice or before delivery', async () => {
    const rate = (id: string, score: unknown, uid = CUSTOMER_UID) =>
      setDoc(doc(as(uid), ratingPath(A, id)), newRating({ customerUid: uid, score }));
    for (const bad of [0, 6, 4.5, '5']) await assertFails(rate(DELIVERED, bad));
    await assertFails(rate(ARRIVED, 5));
    await assertFails(rate(DELIVERED, 5, OTHER_CUSTOMER));
    await assertFails(rate(DELIVERED, 5, 'driver-a'));
    await assertSucceeds(rate(DELIVERED, 4));
    await assertFails(rate(DELIVERED, 5));
    // The old way, a field of the order, is closed.
    await assertFails(
      updateDoc(doc(as(CUSTOMER_UID), orderPath(A, DELIVERED)), {
        rating: 4,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
