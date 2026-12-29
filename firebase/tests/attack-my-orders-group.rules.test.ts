// PLAN 10.2b-a — attacks on the collection-group query over `orders` that "Download my data"
// opened: a modified client calling the SDK with odd filters, cursors and limits, documents
// without a customer, distributors gone or read-only, other `orders` collections anywhere, and a
// field-by-field comparison proving the group rule hands nobody more than the rule of each
// distributor already did. The happy path lives in my-orders-group.rules.test.ts.
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  doc,
  endAt,
  getDoc,
  getDocs,
  limit,
  limitToLast,
  or,
  orderBy,
  query,
  type QueryConstraint,
  setDoc,
  startAfter,
  startAt,
  Timestamp,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedDoc,
  seedWorld,
  signedInAnonymously,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import { orderId, orderPath, phoneOrder, storedOrder } from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
/** A distributor whose documents were deleted: its orders stay behind as a subcollection. */
const GONE = 'dist-gone';
const OTHER_CUSTOMER = 'customer-2';
/** An account deleted by scripts/delete-account.mjs: its orders keep the uid (anonymised). */
const DELETED_ACCOUNT = 'customer-deleted';

const group = (db: Db, ...constraints: QueryConstraint[]) =>
  query(collectionGroup(db, 'orders'), ...constraints);
const mine = (uid: string) => where('customerUid', '==', uid);
const at = (iso: string) => Timestamp.fromDate(new Date(iso));

/** Every seeded order: where it is and whose it is. */
const SEEDED: [path: string, data: Record<string, unknown>][] = [
  [orderPath(A, orderId('mineA1')), storedOrder('delivered', { createdAt: at('2026-03-01') })],
  [orderPath(A, orderId('mineA2')), storedOrder('pending', { createdAt: at('2026-03-02') })],
  [orderPath(B, orderId('mineB')), storedOrder('cancelled', { createdAt: at('2026-03-03') })],
  [orderPath(SUSPENDED, orderId('mineS')), storedOrder('delivered')],
  [orderPath(GONE, orderId('mineG')), storedOrder('delivered')],
  [orderPath(A, orderId('other')), storedOrder('delivered', { customerUid: OTHER_CUSTOMER })],
  [orderPath(B, orderId('otherB')), storedOrder('pending', { customerUid: OTHER_CUSTOMER })],
  [orderPath(A, orderId('phone')), { ...storedOrder('delivered'), ...phoneOrder('owner-a') }],
  [orderPath(A, orderId('ownerB')), storedOrder('delivered', { customerUid: 'owner-b' })],
  [orderPath(B, orderId('driverA')), storedOrder('delivered', { customerUid: 'driver-a' })],
  [orderPath(A, orderId('deleted')), storedOrder('delivered', { customerUid: DELETED_ACCOUNT })],
];

const DISTRIBUTORS = [A, B, SUSPENDED, GONE];

beforeAll(async () => {
  env = await createEnv('attack-my-orders-group');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  for (const [path, data] of SEEDED) await seedDoc(env, path, data);
  // An order saved without a customer field at all (a malformed or older document).
  const { customerUid: _dropped, ...withoutCustomer } = storedOrder('delivered');
  await seedDoc(env, orderPath(A, orderId('noCustomer')), withoutCustomer);
});

describe('orders group — odd queries from a modified client', () => {
  it.each([
    [
      '`in` with someone else’s uid',
      () => where('customerUid', 'in', [CUSTOMER_UID, OTHER_CUSTOMER]),
    ],
    ['`array-contains` on its uid', () => where('customerUid', 'array-contains', CUSTOMER_UID)],
    ['`!=` its uid', () => where('customerUid', '!=', CUSTOMER_UID)],
    ['`>=` its uid', () => where('customerUid', '>=', CUSTOMER_UID)],
    ['`<=` its uid', () => where('customerUid', '<=', CUSTOMER_UID)],
    ['`not-in` [its uid]', () => where('customerUid', 'not-in', [CUSTOMER_UID])],
    ['`== null` (phone orders)', () => where('customerUid', '==', null)],
    ['`== ""`', () => where('customerUid', '==', '')],
  ])('blocks a filter by %s', async (_case, filter) => {
    await assertFails(getDocs(group(verified(env, CUSTOMER_UID), filter(), limit(10))));
  });

  it('blocks a range written with cursors instead of a filter (startAt/endAt on its uid)', async () => {
    const db = verified(env, CUSTOMER_UID);
    const ranged = group(
      db,
      orderBy('customerUid'),
      startAt(CUSTOMER_UID),
      endAt(CUSTOMER_UID),
      limit(10),
    );

    await assertFails(getDocs(ranged));
  });

  it('blocks a filter by its uid on another field (driverUid, createdBy)', async () => {
    const db = verified(env, CUSTOMER_UID);

    await assertFails(getDocs(group(db, where('driverUid', '==', CUSTOMER_UID), limit(10))));
    await assertFails(getDocs(group(db, where('createdBy', '==', CUSTOMER_UID), limit(10))));
  });

  it('blocks an OR that adds someone else’s orders to its own', async () => {
    const db = verified(env, CUSTOMER_UID);
    const either = or(mine(CUSTOMER_UID), where('status', '==', 'pending'));

    await assertFails(getDocs(query(collectionGroup(db, 'orders'), either, limit(10))));
  });

  it('lets extra filters and orders narrow its own orders, and they bring nothing else', async () => {
    const db = verified(env, CUSTOMER_UID);
    const narrowed = [
      group(db, mine(CUSTOMER_UID), where('status', '==', 'delivered'), limit(10)),
      group(db, mine(CUSTOMER_UID), orderBy('totalCents', 'desc'), limit(10)),
      group(db, where('customerUid', 'in', [CUSTOMER_UID]), limit(10)),
    ];

    for (const built of narrowed) {
      const found = await assertSucceeds(getDocs(built));
      expect(found.size).toBeGreaterThan(0);
      expect(found.docs.every((order) => order.data().customerUid === CUSTOMER_UID)).toBe(true);
    }
  });

  it('never lets a page cursor step out of its own orders', async () => {
    const db = verified(env, CUSTOMER_UID);
    const base = [mine(CUSTOMER_UID), orderBy('createdAt', 'desc')];
    const first = await getDocs(group(db, ...base, limit(1)));
    const rest = await assertSucceeds(
      getDocs(group(db, ...base, startAfter(first.docs[0]), limit(50))),
    );
    const byValue = await assertSucceeds(
      getDocs(group(db, ...base, startAfter(at('2030-01-01')), limit(50))),
    );

    for (const page of [rest, byValue]) {
      expect(page.docs.every((order) => order.data().customerUid === CUSTOMER_UID)).toBe(true);
    }
    expect(first.size + rest.size).toBe(byValue.size);
  });

  it('holds the cap with limitToLast too: 50 passes, 51 is refused', async () => {
    const db = verified(env, CUSTOMER_UID);
    const base = [mine(CUSTOMER_UID), orderBy('createdAt', 'desc')];

    await assertSucceeds(getDocs(group(db, ...base, limitToLast(50))));
    await assertFails(getDocs(group(db, ...base, limitToLast(51))));
    await assertFails(getDocs(group(db, ...base, limit(51))));
  });

  it('leaves out an order without a customer field and still answers the query', async () => {
    const found = await assertSucceeds(
      getDocs(group(verified(env, CUSTOMER_UID), mine(CUSTOMER_UID), limit(50))),
    );

    expect(found.docs.map((order) => order.id)).not.toContain(orderId('noCustomer'));
  });
});

describe('orders group — a single document by path', () => {
  it('blocks a get of someone else’s order and of a phone order, wherever it is', async () => {
    const db = verified(env, CUSTOMER_UID);

    await assertFails(getDoc(doc(db, orderPath(A, orderId('other')))));
    await assertFails(getDoc(doc(db, orderPath(B, orderId('otherB')))));
    await assertFails(getDoc(doc(db, orderPath(A, orderId('phone')))));
    await assertFails(getDoc(doc(db, orderPath(A, orderId('noCustomer')))));
  });

  it('blocks a get of a missing order outside distributors (the group grants no get)', async () => {
    const db = verified(env, CUSTOMER_UID);

    await assertFails(getDoc(doc(db, `users/${CUSTOMER_UID}/orders/${orderId('x')}`)));
    await assertFails(getDoc(doc(db, `orders/${orderId('x')}`)));
  });
});

describe('orders group — nobody can plant an `orders` collection the group would reach', () => {
  const planted = { ...storedOrder('delivered'), customerUid: CUSTOMER_UID };

  it.each([
    ['at the root', `orders/${orderId('root')}`],
    ['under its own profile', `users/${CUSTOMER_UID}/orders/${orderId('user')}`],
    ['under its own address', `users/${CUSTOMER_UID}/addresses/a0/orders/${orderId('addr')}`],
    ['under another account’s profile', `users/${OTHER_CUSTOMER}/orders/${orderId('victim')}`],
    ['under an order', `${orderPath(A, orderId('mineA1'))}/orders/${orderId('nested')}`],
    ['under a distributor’s contact', `distributors/${A}/orderContacts/x/orders/${orderId('c')}`],
    ['under platform', `platform/launch/orders/${orderId('plat')}`],
  ])('blocks writing an order %s', async (_where, path) => {
    for (const uid of [CUSTOMER_UID, OTHER_CUSTOMER, 'owner-a']) {
      await assertFails(setDoc(doc(verified(env, uid), path), planted));
    }
  });

  it('keeps `orders` a single collection in the rules: under distributors, and the group only lists', () => {
    const rules = readFileSync(process.env.RULES_FILE ?? 'firebase/firestore.rules', 'utf8');
    const named = [...rules.matchAll(/match\s+(\S*)\/orders\/\{/g)].map((m) => m[1]);

    // The nested `match /orders/{orderId}` sits inside `match /distributors/{d}`; the other is the group.
    expect(named.sort()).toEqual(['', '/{path=**}'].sort());
    const groupRule = rules.slice(rules.indexOf('match /{path=**}/orders/{orderId}'));
    const body = groupRule.slice(0, groupRule.indexOf('}\n'));
    expect(body.match(/allow\s+(\w+(?:,\s*\w+)*)/g)).toEqual(['allow list']);
  });
});

describe('orders group — who asks', () => {
  it.each([
    ['an anonymous visitor', () => anonymous(env)],
    ['an anonymous session on the deleted uid', () => signedInAnonymously(env, DELETED_ACCOUNT)],
    [
      'a password session on the deleted uid',
      () => verifiedThrough(env, DELETED_ACCOUNT, 'password'),
    ],
    ['a phone session on the deleted uid', () => verifiedThrough(env, DELETED_ACCOUNT, 'phone')],
    ['a custom token on the deleted uid', () => verifiedThrough(env, DELETED_ACCOUNT, 'custom')],
    ['a new Google account of that person (new uid)', () => verified(env, 'customer-deleted-2')],
  ])('keeps the orders of a deleted account from %s', async (_who, connect) => {
    const db = connect();
    await assertFails(getDocs(group(db, mine(DELETED_ACCOUNT), limit(50))));
  });

  it('gives a member who also orders as a customer only its own orders, not those it serves', async () => {
    const asOwnerB = await assertSucceeds(
      getDocs(group(verified(env, 'owner-b'), mine('owner-b'), limit(50))),
    );
    const asDriverA = await assertSucceeds(
      getDocs(group(verified(env, 'driver-a'), mine('driver-a'), limit(50))),
    );

    expect(asOwnerB.docs.map((order) => order.id)).toEqual([orderId('ownerB')]);
    expect(asDriverA.docs.map((order) => order.id)).toEqual([orderId('driverA')]);
  });

  it.each([
    ['the owner of A', 'owner-a'],
    ['a driver of A', 'driver-a'],
    ['the owner of B', 'owner-b'],
  ])('blocks %s from the shop’s pending orders through the group', async (_who, uid) => {
    await assertFails(
      getDocs(group(verified(env, uid), where('status', '==', 'pending'), limit(50))),
    );
  });
});

describe('orders group — hands nobody more than the rule of each distributor', () => {
  // For each account, what the group query returns must be exactly what the same filter returns
  // distributor by distributor through the per-distributor rule (allowed there for the customer,
  // also read-only or with its distributor gone), document by document and field by field.
  it.each([CUSTOMER_UID, OTHER_CUSTOMER, 'owner-a', 'owner-b', 'driver-a', 'dispatcher-a'])(
    'matches the per-distributor answer field by field for %s',
    async (uid) => {
      const db = verified(env, uid);
      const viaGroup = await assertSucceeds(getDocs(group(db, mine(uid), limit(50))));

      const viaEach = new Map<string, Record<string, unknown>>();
      for (const d of DISTRIBUTORS) {
        const there = query(collection(db, `distributors/${d}/orders`), mine(uid), limit(50));
        const found = await assertSucceeds(getDocs(there));
        for (const order of found.docs) viaEach.set(order.ref.path, order.data());
      }

      const fromGroup = new Map(viaGroup.docs.map((order) => [order.ref.path, order.data()]));
      expect([...fromGroup.keys()].sort()).toEqual([...viaEach.keys()].sort());
      for (const [path, data] of fromGroup) expect(data).toEqual(viaEach.get(path));
      for (const data of fromGroup.values()) expect(data.customerUid).toBe(uid);
    },
  );

  it('lists the orders of a suspended distributor and of one whose documents are gone, as before', async () => {
    const db = verified(env, CUSTOMER_UID);
    const found = await getDocs(group(db, mine(CUSTOMER_UID), limit(50)));
    const places = new Set(found.docs.map((order) => order.ref.parent.parent?.id));

    expect([...places].sort()).toEqual([A, B, SUSPENDED, GONE].sort());
    for (const d of [SUSPENDED, GONE]) {
      await assertSucceeds(
        getDocs(query(collection(db, `distributors/${d}/orders`), mine(CUSTOMER_UID), limit(50))),
      );
    }
  });
});
