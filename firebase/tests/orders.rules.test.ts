// PLAN 4.3 — orders: who creates them and how (PLAN 4.2 and 4.4 data), who reads them, and the
// one live order per customer. The changes of status are in order-transitions.rules.test.ts.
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
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { MAX_ORDER_LINES, MAX_PHONE_ORDER_CYLINDERS } from '../../src/domain/orders/constants';
import { PRIVACY_VERSION, TERMS_VERSION } from '../../src/domain/legal/versions';
import { promisedMinutesFor } from '../../src/domain/orders/creation';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedAcceptedProfile,
  seedProfile,
  seedWorld,
  unverified,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  entryId,
  entryPath,
  line,
  livePath,
  logEntry,
  newOrder,
  orderId,
  orderPath,
  INSIDE,
  OUTSIDE,
  phoneOrder,
  PLANT,
  placeOrder,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const OTHER_CUSTOMER = 'customer-2';
const RADIUS_KM = 5;
const KM_PER_DEGREE = 111.19508;
const northOf = (share: number) => ({
  lat: PLANT.lat + (RADIUS_KM * share) / KM_PER_DEGREE,
  lng: PLANT.lng,
});
/** Due east along the same latitude: the great circle bends, so the share is smaller. */
const eastOf = (share: number) => ({
  lat: PLANT.lat,
  lng: PLANT.lng + (RADIUS_KM * share) / (KM_PER_DEGREE * Math.cos((PLANT.lat * Math.PI) / 180)),
});

const customer = () => verified(env, CUSTOMER_UID);
const order = (change: Record<string, unknown> = {}) => newOrder(CUSTOMER_UID, change);
const place = (db: Db, change: Record<string, unknown> = {}, d = A) =>
  placeOrder(db, { d, order: order(change) });

beforeAll(async () => {
  env = await createEnv('orders');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedProfile(env, OTHER_CUSTOMER);
  for (const d of [A, B, WORLD.suspended.d, WORLD.expired.d, WORLD.pastDue.d, WORLD.pending.d]) {
    await seedCatalog(env, d);
  }
});

describe('a customer placing an order from the app (PLAN 4.2)', () => {
  it('places one at the catalogue price, with its first log entry and its live order', async () => {
    await assertSucceeds(place(customer()));
  });

  it('places one with both ways of selling and several products', async () => {
    const lines = [
      line({ quantity: 1 }),
      line({ saleMode: 'full', quantity: 1, listPriceCents: 18500, unitPriceCents: 18500 }),
      line({
        productId: 'p01',
        quantity: 1,
        weightKg: 45,
        name: 'Balón 45 kg',
        listPriceCents: 21000,
        unitPriceCents: 21000,
      }),
    ];
    await assertSucceeds(place(customer(), { lines }));
  });

  it('refuses an order without its log entry or without its live order', async () => {
    await assertFails(placeOrder(customer(), { order: order(), entry: null }));
    await assertFails(placeOrder(customer(), { order: order(), live: null }));
  });

  it('refuses a live order that names another order', async () => {
    const live = { orderId: orderId('other'), updatedAt: serverTimestamp() };
    await assertFails(placeOrder(customer(), { order: order(), live }));
  });

  it('refuses a second order while the first one is alive, and takes it once it is over', async () => {
    const first = orderId('first');
    await assertSucceeds(placeOrder(customer(), { id: first, order: order() }));
    await assertFails(placeOrder(customer(), { id: orderId('second'), order: order() }));

    await seedOrder(env, first, storedOrder('delivered'));
    await assertSucceeds(placeOrder(customer(), { id: orderId('third'), order: order() }));
  });

  it('lets another customer order while the first has an order alive', async () => {
    await assertSucceeds(place(customer()));
    await assertSucceeds(
      placeOrder(verified(env, OTHER_CUSTOMER), {
        order: newOrder(OTHER_CUSTOMER),
        id: orderId('o2'),
      }),
    );
  });

  it('refuses an account without a profile (no accepted terms)', async () => {
    const stranger = verified(env, 'no-profile');
    await assertFails(placeOrder(stranger, { order: newOrder('no-profile') }));
  });

  // User, 2026-12-14: not only the screen asks for the current texts.
  it.each([
    ['older terms', { terms: '0.1', privacy: PRIVACY_VERSION }],
    ['an older privacy policy', { terms: TERMS_VERSION, privacy: '0.1' }],
    ['no acceptance of the terms', { privacy: PRIVACY_VERSION }],
    ['no acceptance of the privacy policy', { terms: TERMS_VERSION }],
  ])('refuses an account with %s, and takes it once it holds the current ones', async (_, held) => {
    await seedAcceptedProfile(env, OTHER_CUSTOMER, held);
    const placeOther = () =>
      placeOrder(verified(env, OTHER_CUSTOMER), { order: newOrder(OTHER_CUSTOMER) });
    await assertFails(placeOther());
    await seedAcceptedProfile(env, OTHER_CUSTOMER, {
      terms: TERMS_VERSION,
      privacy: PRIVACY_VERSION,
    });
    await assertSucceeds(placeOther());
  });

  it('refuses a session that did not come in through Google', async () => {
    await assertFails(placeOrder(unverified(env, CUSTOMER_UID), { order: order() }));
    await assertFails(
      placeOrder(verifiedThrough(env, CUSTOMER_UID, 'password'), { order: order() }),
    );
    await assertFails(placeOrder(anonymous(env), { order: order() }));
  });

  it('refuses an order in the name of another account', async () => {
    await assertFails(placeOrder(customer(), { order: newOrder(OTHER_CUSTOMER) }));
    await assertFails(place(customer(), { customerUid: OTHER_CUSTOMER }));
    const entry = logEntry({ byUid: CUSTOMER_UID });
    await assertFails(
      placeOrder(customer(), { order: order({ createdBy: OTHER_CUSTOMER }), entry }),
    );
  });

  it('refuses an id that is not an automatic one', async () => {
    await assertFails(placeOrder(customer(), { id: 'my-order', order: order() }));
  });

  describe('frozen prices: every line at the list price of the catalogue now', () => {
    it.each([
      ['a lower list price', { listPriceCents: 5100, unitPriceCents: 5100 }],
      ['an inflated "before" price', { listPriceCents: 6000 }],
      ['a discount without promotion', { unitPriceCents: 5000, discountCents: 400 }],
      ['a promotion the request does not take (PLAN 4.2)', { promotionId: 'o00' }],
      ['the refill price for a full cylinder', { saleMode: 'full' }],
      ['another brand', { brand: 'Marca Dos' }],
      ['another name', { name: 'Balón grande' }],
      ['another weight', { weightKg: 15 }],
      ['half a cylinder', { quantity: 1.5 }],
      ['no cylinder', { quantity: 0 }],
      ['an unknown sale mode', { saleMode: 'gift' }],
      ['a product slot that does not exist', { productId: 'p29' }],
      ['a product id that is not a slot', { productId: '../p00' }],
      ['an extra field', { note: 'x' }],
      ['a lower unit price', { unitPriceCents: 5000 }],
      ['a discount on a list price', { discountCents: 400 }],
    ])('refuses %s', async (_case, change) => {
      await assertFails(place(customer(), { lines: [line(change)] }));
    });

    it('refuses a product off sale and a full cylinder the catalogue does not sell', async () => {
      await assertFails(place(customer(), { lines: [line({ productId: 'p02' })] }));
      const full45 = line({
        productId: 'p01',
        saleMode: 'full',
        weightKg: 45,
        name: 'Balón 45 kg',
        listPriceCents: 21000,
        unitPriceCents: 21000,
        quantity: 1,
      });
      await assertFails(place(customer(), { lines: [full45] }));
    });

    it('refuses a total that is not the sum of the lines', async () => {
      await assertFails(place(customer(), { totalCents: 10300 }));
      await assertFails(place(customer(), { totalCents: 0 }));
    });

    it('refuses another currency, or no lines', async () => {
      await assertFails(place(customer(), { currency: 'USD' }));
      await assertFails(place(customer(), { lines: [], totalCents: 0 }));
    });

    // The domain merges them (lineRequestsIssue); the rules do not spend expressions on it:
    // each line is priced and counted, so two lines of the same thing change nothing.
    it('lets the same product and mode come in two lines, both priced and counted', async () => {
      const twice = [line({ quantity: 1 }), line({ quantity: 1 })];
      await assertSucceeds(place(customer(), { lines: twice }));
    });

    it('refuses the price of another distributor', async () => {
      await env.withSecurityRulesDisabled(async (context) => {
        const { updateDoc } = await import('firebase/firestore');
        await updateDoc(doc(context.firestore(), `distributors/${B}/products/p00`), {
          refillPriceCents: 4000,
        });
      });
      await assertFails(
        place(customer(), { lines: [line({ listPriceCents: 4000, unitPriceCents: 4000 })] }),
      );
    });
  });

  it("caps the cylinders at the distributor's maxCylindersPerOrder (3)", async () => {
    await assertSucceeds(place(customer(), { lines: [line({ quantity: 3 })] }));
    await env.clearFirestore();
    await seedWorld(env);
    await seedCatalog(env, A);
    await assertFails(place(customer(), { lines: [line({ quantity: 4 })] }));
  });

  it('refuses an app order that says it is outside, also when it is', async () => {
    const outside = newOrder(CUSTOMER_UID, { outsideCoverage: true }, OUTSIDE);
    await assertFails(placeOrder(customer(), { order: outside, point: OUTSIDE }));
  });

  it('refuses an app order dressed as a phone order, with its live order', async () => {
    const live = { orderId: orderId('new'), updatedAt: serverTimestamp() };
    await assertFails(
      placeOrder(customer(), { order: order({ origin: 'phone' }), live, byRole: 'customer' }),
    );
  });

  it('refuses an address outside the coverage circle, or flagged as outside', async () => {
    await assertFails(
      placeOrder(customer(), { order: newOrder(CUSTOMER_UID, {}, OUTSIDE), point: OUTSIDE }),
    );
    await assertFails(place(customer(), { outsideCoverage: true }));
  });

  it('prices every line, also the third one', async () => {
    const lines = [
      line({ quantity: 1 }),
      line({ productId: 'p03', quantity: 1 }),
      line({ productId: 'p04', quantity: 1, listPriceCents: 5100, unitPriceCents: 5100 }),
    ];
    await assertFails(place(customer(), { lines }));
  });

  it('promises the minimum next to the plant', async () => {
    await assertSucceeds(
      placeOrder(customer(), { order: newOrder(CUSTOMER_UID, {}, PLANT), point: PLANT }),
    );
  });

  // The circle of 5 km around the plant, measured like haversineKm: 0.1 % of margin.
  it.each([
    ['just inside, due north', northOf(0.9985), true],
    ['just outside, due north', northOf(1.0015), false],
    ['just inside, due east', eastOf(0.995), true],
  ])('takes the edge of the circle as the domain does: %s', async (_case, point, inside) => {
    const write = placeOrder(customer(), { order: newOrder(CUSTOMER_UID, {}, point), point });
    await (inside ? assertSucceeds(write) : assertFails(write));
  });

  it('refuses a promised time that is not the one of the distance', async () => {
    const promised = promisedMinutesFor(PLANT, OUTSIDE);
    await assertFails(place(customer(), { promisedMinutes: promised }));
    await assertFails(place(customer(), { promisedMinutes: 1 }));
  });

  it.each([
    ['a status other than pending', { status: 'assigned' }],
    ['a driver', { driverUid: 'driver-a' }],
    ['a payment', { payment: { method: 'yape', amountCents: 10400 } }],
    ['a rating', { rating: 5 }],
    ['the rating field of before 2026-12-13, empty', { rating: null }],
    ['a cancellation', { cancellation: { reason: 'duplicate' } }],
    ['a timestamp of a later status', { assignedAt: serverTimestamp() }],
    ['the phone origin', { origin: 'phone' }],
    ['the name in the order', { customerName: 'C. Persona' }],
    ['the address in the order', { address: { point: INSIDE, line: 'Calle 1', reference: null } }],
    ['no zone', { zone: null }],
    ['a promised time that is not whole', { promisedMinutes: 8.5 }],
    ['an extra field', { coupon: 'GRATIS' }],
  ])('refuses %s', async (_case, change) => {
    await assertFails(place(customer(), change));
  });

  it.each([
    ['a listing not approved yet', WORLD.pending.d],
    ['a suspended distributor', WORLD.suspended.d],
    ['a trial that ended', WORLD.expired.d],
    ['an unpaid one', WORLD.pastDue.d],
  ])('refuses an order to %s', async (_case, d) => {
    await assertFails(place(customer(), {}, d));
  });

  it('refuses an order born in a later status, even with an entry that says so', async () => {
    const entry = logEntry({ byUid: CUSTOMER_UID, to: 'assigned' });
    await assertFails(placeOrder(customer(), { order: order({ status: 'assigned' }), entry }));
  });

  it('refuses a new order that leaves the live order on the previous one', async () => {
    const first = orderId('first');
    await assertSucceeds(placeOrder(customer(), { id: first, order: order() }));
    await seedOrder(env, first, storedOrder('delivered'));
    await assertFails(placeOrder(customer(), { id: orderId('next'), order: order(), live: null }));
  });

  it('refuses a live order with another field or another time', async () => {
    const id = orderId('live');
    const live = (change: Record<string, unknown>) => ({
      orderId: id,
      updatedAt: serverTimestamp(),
      ...change,
    });
    await assertFails(placeOrder(customer(), { id, order: order(), live: live({ extra: 1 }) }));
    await assertFails(
      placeOrder(customer(), { id, order: order(), live: live({ updatedAt: new Date() }) }),
    );
  });

  it('refuses a creation entry that lies', async () => {
    const lying = [
      logEntry({ byRole: 'owner' }),
      logEntry({ from: 'pending' }),
      logEntry({ to: 'assigned' }),
      logEntry({ note: 'Hola' }),
      logEntry({ byUid: OTHER_CUSTOMER }),
      logEntry({ previousDriverUid: 'driver-a' }),
      logEntry({ reason: 'duplicate' }),
      { ...logEntry(), extra: true },
    ];
    for (const entry of lying) {
      await assertFails(placeOrder(customer(), { order: order(), entry }));
    }
  });
});

describe('the office taking an order by phone (PLAN 4.4)', () => {
  const owner = () => verified(env, 'owner-a');
  const call = (db: Db, uid: string, change: Record<string, unknown> = {}, d = A) =>
    placeOrder(db, { d, order: phoneOrder(uid, change) });

  it('lets the owner and the dispatcher take one', async () => {
    await assertSucceeds(call(owner(), 'owner-a'));
    await assertSucceeds(
      placeOrder(verified(env, 'dispatcher-a'), {
        id: orderId('disp'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
      }),
    );
  });

  it('refuses the dispatcher logging itself as the owner', async () => {
    await assertFails(
      placeOrder(verified(env, 'dispatcher-a'), { order: phoneOrder('dispatcher-a') }),
    );
  });

  it('refuses the driver, a customer and the owner of another distributor', async () => {
    await assertFails(
      placeOrder(verified(env, 'driver-a'), { order: phoneOrder('driver-a'), byRole: 'driver' }),
    );
    await assertFails(
      placeOrder(customer(), { order: phoneOrder(CUSTOMER_UID), byRole: 'customer' }),
    );
    await assertFails(call(verified(env, 'owner-b'), 'owner-b'));
  });

  it('refuses it while the distributor is read-only, but not before the listing is approved', async () => {
    await assertFails(
      call(verified(env, 'owner-suspended'), 'owner-suspended', {}, WORLD.suspended.d),
    );
    await assertFails(call(verified(env, 'owner-expired'), 'owner-expired', {}, WORLD.expired.d));
    await assertSucceeds(
      call(verified(env, 'owner-pending'), 'owner-pending', {}, WORLD.pending.d),
    );
  });

  it('refuses an office order dressed as an app order, or a flag that is not a yes or no', async () => {
    await assertFails(
      placeOrder(owner(), {
        order: phoneOrder('owner-a', { origin: 'app' }),
        live: null,
        byRole: 'owner',
      }),
    );
    await assertFails(call(owner(), 'owner-a', { outsideCoverage: 'no' }));
  });

  it('refuses an id that is not an automatic one', async () => {
    // Its log entry gets an automatic id, so only the order's id is wrong.
    const id = `${orderId('phone').slice(0, 19)}_`;
    await assertFails(placeOrder(owner(), { id, order: phoneOrder('owner-a') }));
  });

  it('refuses a seventh line left out of the total', async () => {
    const slots = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];
    const six = slots.map((productId) => line({ productId, quantity: 1 }));
    const seventh = line({ productId: 'p08', quantity: 1, listPriceCents: 1, unitPriceCents: 1 });
    const sevenLines = phoneOrder('owner-a', { lines: [...six, seventh], totalCents: 6 * 5200 });
    await assertFails(placeOrder(owner(), { id: orderId('free'), order: sevenLines }));
  });

  it('ties no customer account to it', async () => {
    await assertFails(call(owner(), 'owner-a', { customerUid: CUSTOMER_UID }));
  });

  it(`goes over the customer cap up to ${MAX_PHONE_ORDER_CYLINDERS} cylinders, not beyond`, async () => {
    const truck = [line({ quantity: 60 }), line({ productId: 'p03', quantity: 39 })];
    await assertSucceeds(call(owner(), 'owner-a', { lines: truck }));
    const tooMany = [line({ quantity: 60 }), line({ productId: 'p03', quantity: 40 })];
    await assertFails(
      placeOrder(owner(), {
        id: orderId('many'),
        order: phoneOrder('owner-a', { lines: tooMany }),
      }),
    );
  });

  it('takes an address outside the circle only flagged as outside, and the reverse', async () => {
    const outside = (flag: boolean) => phoneOrder('owner-a', { outsideCoverage: flag }, OUTSIDE);
    await assertFails(
      placeOrder(owner(), { id: orderId('out1'), order: outside(false), point: OUTSIDE }),
    );
    await assertSucceeds(
      placeOrder(owner(), { id: orderId('out2'), order: outside(true), point: OUTSIDE }),
    );
    await assertFails(call(owner(), 'owner-a', { outsideCoverage: true }));
  });

  it(`prices up to ${MAX_ORDER_LINES} lines, each of another product, and no more`, async () => {
    const slots = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'];
    const lines = (count: number) =>
      slots.slice(0, count).map((productId) => line({ productId, quantity: 1 }));
    await assertSucceeds(call(owner(), 'owner-a', { lines: lines(MAX_ORDER_LINES) }));
    await assertFails(
      placeOrder(owner(), {
        id: orderId('seven'),
        order: phoneOrder('owner-a', { lines: lines(MAX_ORDER_LINES + 1) }),
      }),
    );
  });

  it('prices both ways of selling of the same product as two lines', async () => {
    const both = (productId: string) => [
      line({ productId, quantity: 1 }),
      line({
        productId,
        saleMode: 'full',
        quantity: 1,
        listPriceCents: 18500,
        unitPriceCents: 18500,
      }),
    ];
    const lines = ['p00', 'p03', 'p04'].flatMap(both);
    await assertSucceeds(call(owner(), 'owner-a', { lines }));
  });

  it('writes no live order for anybody', async () => {
    const live = { orderId: orderId('new'), updatedAt: serverTimestamp() };
    await assertFails(placeOrder(owner(), { order: phoneOrder('owner-a'), live }));
  });
});

describe('who reads orders', () => {
  const MINE = orderId('mine');
  const THEIRS = orderId('theirs');
  const CARRIED = orderId('carried');

  beforeEach(async () => {
    await seedOrder(env, MINE, storedOrder('pending'));
    await seedOrder(env, THEIRS, storedOrder('pending', { customerUid: OTHER_CUSTOMER }));
    await seedOrder(env, CARRIED, storedOrder('onTheWay', { customerUid: OTHER_CUSTOMER }));
    await seedOrder(env, orderId('inB'), storedOrder('pending'), B);
  });

  const orders = (db: Db, d = A) => collection(db, `distributors/${d}/orders`);

  it('lets the customer read only its own orders, also in a list that says so', async () => {
    await assertSucceeds(getDoc(doc(customer(), orderPath(A, MINE))));
    await assertFails(getDoc(doc(customer(), orderPath(A, THEIRS))));
    await assertSucceeds(
      getDocs(query(orders(customer()), where('customerUid', '==', CUSTOMER_UID), limit(20))),
    );
    await assertFails(getDocs(query(orders(customer()), limit(20))));
  });

  it('lets the owner and the dispatcher read and list every order of theirs, not of B', async () => {
    for (const uid of ['owner-a', 'dispatcher-a']) {
      await assertSucceeds(getDoc(doc(verified(env, uid), orderPath(A, THEIRS))));
      await assertSucceeds(getDocs(query(orders(verified(env, uid)), limit(50))));
    }
    await assertFails(getDoc(doc(verified(env, 'owner-b'), orderPath(A, THEIRS))));
    await assertFails(getDocs(query(orders(verified(env, 'owner-b')), limit(50))));
  });

  it('lets only the owner and the dispatcher ask for an id not written yet (a retried phone order)', async () => {
    const reserved = orderPath(A, orderId('reserved'));
    for (const uid of ['owner-a', 'dispatcher-a']) {
      await assertSucceeds(getDoc(doc(verified(env, uid), reserved)));
    }
    await assertFails(getDoc(doc(verified(env, 'owner-b'), reserved)));
    await assertFails(getDoc(doc(verified(env, 'driver-a'), reserved)));
    await assertFails(getDoc(doc(customer(), reserved)));
    await assertFails(getDoc(doc(anonymous(env), reserved)));
    await assertFails(getDoc(doc(verifiedThrough(env, 'dispatcher-a', 'password'), reserved)));
  });

  it('caps a list at 50', async () => {
    await assertFails(getDocs(query(orders(verified(env, 'owner-a')), limit(51))));
  });

  it('lets the driver read the orders it carries, and no other', async () => {
    const driver = () => verified(env, 'driver-a');
    await assertSucceeds(getDoc(doc(driver(), orderPath(A, CARRIED))));
    await assertFails(getDoc(doc(driver(), orderPath(A, THEIRS))));
    await assertSucceeds(
      getDocs(query(orders(driver()), where('driverUid', '==', 'driver-a'), limit(20))),
    );
    await assertFails(getDocs(query(orders(driver()), limit(20))));
    await assertFails(
      getDocs(query(orders(driver()), where('status', '==', 'pending'), limit(20))),
    );
  });

  it('keeps orders from anonymous visitors and from other sessions', async () => {
    await assertFails(getDoc(doc(anonymous(env), orderPath(A, MINE))));
    await assertFails(
      getDoc(doc(verifiedThrough(env, CUSTOMER_UID, 'password'), orderPath(A, MINE))),
    );
  });

  it('lets whoever reads the order read its log, and nobody else', async () => {
    const entry = entryPath(A, MINE, entryId('seeded'));
    await assertSucceeds(getDoc(doc(customer(), entry)));
    await assertSucceeds(getDoc(doc(verified(env, 'dispatcher-a'), entry)));
    await assertFails(getDoc(doc(verified(env, OTHER_CUSTOMER), entry)));
    await assertFails(getDoc(doc(verified(env, 'driver-a'), entry)));
    await assertFails(getDoc(doc(verified(env, 'owner-b'), entry)));
    const log = collection(customer(), `${orderPath(A, MINE)}/history`);
    await assertSucceeds(getDocs(query(log, limit(50))));
    await assertFails(getDocs(query(log, limit(51))));
  });

  it('lets only the customer read its live order', async () => {
    await assertSucceeds(place(customer(), {}, B));
    await assertSucceeds(getDoc(doc(customer(), livePath(B, CUSTOMER_UID))));
    await assertFails(getDoc(doc(verified(env, 'owner-b'), livePath(B, CUSTOMER_UID))));
  });

  it('deletes nothing: orders, entries, live orders', async () => {
    await assertSucceeds(place(customer(), {}, B));
    await assertFails(deleteDoc(doc(verified(env, 'owner-a'), orderPath(A, MINE))));
    await assertFails(deleteDoc(doc(customer(), orderPath(A, MINE))));
    await assertFails(deleteDoc(doc(customer(), entryPath(A, MINE, entryId('seeded')))));
    await assertFails(deleteDoc(doc(customer(), livePath(B, CUSTOMER_UID))));
  });
});
