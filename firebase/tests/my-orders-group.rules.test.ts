// PLAN 10.2b-a — "Download my data": an account finds its own orders in every distributor with
// one collection-group query on `orders` filtered by its own uid. Nobody else's, never unbounded,
// never without that filter. The rest of what the download reads goes by rules tested elsewhere.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  type QueryConstraint,
  Timestamp,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EXPORT_PAGE_SIZE } from '../../src/domain/account/constants';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedDoc,
  seedWorld,
  signedInAnonymously,
  unverified,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  orderId,
  orderPath,
  phoneOrder,
  storedContact,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const OTHER_CUSTOMER = 'customer-2';

const groupQuery = (db: Db, ...constraints: QueryConstraint[]) =>
  query(collectionGroup(db, 'orders'), ...constraints);

/** The query of the download: the account's own orders, newest first, one page. */
const myOrders = (db: Db, uid: string, max = EXPORT_PAGE_SIZE) =>
  groupQuery(db, where('customerUid', '==', uid), orderBy('createdAt', 'desc'), limit(max));

beforeAll(async () => {
  env = await createEnv('my-orders-group');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedDoc(env, orderPath(A, orderId('mine-a')), storedOrder('delivered'));
  await seedDoc(env, orderPath(B, orderId('mine-b')), storedOrder('cancelled'));
  await seedDoc(env, orderPath(SUSPENDED, orderId('mine-s')), storedOrder('delivered'));
  await seedDoc(
    env,
    orderPath(A, orderId('other')),
    storedOrder('delivered', { customerUid: OTHER_CUSTOMER }),
  );
  await seedDoc(env, orderPath(A, orderId('phone')), {
    ...storedOrder('delivered'),
    ...phoneOrder('owner-a'),
  });
});

describe('orders — my orders in every distributor (collection group)', () => {
  it('lets a customer find its own orders across distributors, a suspended one included', async () => {
    const found = await assertSucceeds(
      getDocs(myOrders(verified(env, CUSTOMER_UID), CUSTOMER_UID)),
    );

    const places = found.docs.map((order) => order.ref.parent.parent?.id).sort();
    expect(places).toEqual([A, B, SUSPENDED].sort());
  });

  it('brings only the account’s own orders: never another customer’s nor a phone order', async () => {
    const found = await getDocs(myOrders(verified(env, CUSTOMER_UID), CUSTOMER_UID));

    expect(found.docs.every((order) => order.data().customerUid === CUSTOMER_UID)).toBe(true);
  });

  it('lets the query go without the order by date', async () => {
    const db = verified(env, CUSTOMER_UID);

    await assertSucceeds(
      getDocs(groupQuery(db, where('customerUid', '==', CUSTOMER_UID), limit(EXPORT_PAGE_SIZE))),
    );
  });

  it.each([
    ['another customer’s uid', (db: Db) => myOrders(db, OTHER_CUSTOMER)],
    ['no filter', (db: Db) => groupQuery(db, limit(10))],
    [
      'a filter by driver',
      (db: Db) => groupQuery(db, where('driverUid', '==', 'driver-a'), limit(10)),
    ],
    [
      'a filter by status',
      (db: Db) => groupQuery(db, where('status', '==', 'delivered'), limit(10)),
    ],
    ['no limit', (db: Db) => groupQuery(db, where('customerUid', '==', CUSTOMER_UID))],
    ['an oversized limit', (db: Db) => myOrders(db, CUSTOMER_UID, EXPORT_PAGE_SIZE + 1)],
  ])('blocks a customer’s collection-group query with %s', async (_case, build) => {
    await assertFails(getDocs(build(verified(env, CUSTOMER_UID))));
  });

  it.each([
    ['the owner of the distributor', 'owner-a'],
    ['the dispatcher of the distributor', 'dispatcher-a'],
    ['a driver of the distributor', 'driver-a'],
    ['the owner of another distributor', 'owner-b'],
  ])('blocks %s from listing a customer’s orders across distributors', async (_who, uid) => {
    await assertFails(getDocs(myOrders(verified(env, uid), CUSTOMER_UID)));
  });

  it.each([
    ['an anonymous visitor', () => anonymous(env)],
    ['an anonymous session on that uid', () => signedInAnonymously(env, CUSTOMER_UID)],
    ['a session with a password', () => verifiedThrough(env, CUSTOMER_UID, 'password')],
    ['a Google session without a verified e-mail', () => unverified(env, CUSTOMER_UID)],
  ])('blocks %s from the query, even filtered by that uid', async (_who, connect) => {
    await assertFails(getDocs(myOrders(connect(), CUSTOMER_UID)));
  });
});

// Why the download does NOT read the account's contacts by `documentId() in` (role-walker
// 2026-12-29): the rules check such a query of the customer id by id, so they cannot evaluate it
// past 20 ids, and one id without its document refuses it all. The download reads its contacts
// by date instead (contactsIn in src/data/account-export-repo.ts). Measured here so a change in
// the emulator or in the rule shows.
const MOST_IDS_THE_RULES_EVALUATE = 20;

describe('orderContacts — the account’s own contacts by order id (download my data)', () => {
  const ids = Array.from({ length: MOST_IDS_THE_RULES_EVALUATE + 1 }, (_, i) =>
    orderId(`c${String(i).padStart(2, '0')}`),
  );
  const contactsById = (db: Db, some: readonly string[]) =>
    query(
      collection(db, `distributors/${A}/orderContacts`),
      where('customerUid', '==', CUSTOMER_UID),
      where(documentId(), 'in', [...some]),
      limit(some.length),
    );

  beforeEach(async () => {
    for (const id of ids) await seedDoc(env, contactPath(A, id), storedContact(CUSTOMER_UID));
  });

  it('lets the customer read 20 of its contacts by id', async () => {
    const db = verified(env, CUSTOMER_UID);

    const found = await assertSucceeds(
      getDocs(contactsById(db, ids.slice(0, MOST_IDS_THE_RULES_EVALUATE))),
    );

    expect(found.size).toBe(MOST_IDS_THE_RULES_EVALUATE);
  });

  it('refuses 21 of its own contacts by id', async () => {
    await assertFails(getDocs(contactsById(verified(env, CUSTOMER_UID), ids)));
  });

  it('lets the customer read all of them by date, the way the download does', async () => {
    const db = verified(env, CUSTOMER_UID);
    const byDate = query(
      collection(db, `distributors/${A}/orderContacts`),
      where('customerUid', '==', CUSTOMER_UID),
      where('createdAt', '>=', Timestamp.fromMillis(0)),
      orderBy('createdAt', 'desc'),
      limit(EXPORT_PAGE_SIZE),
    );

    const found = await assertSucceeds(getDocs(byDate));

    expect(found.size).toBe(ids.length);
  });

  it('refuses the whole query when one id has no contact', async () => {
    const some = [...ids.slice(0, 2), orderId('no-contact')];

    await assertFails(getDocs(contactsById(verified(env, CUSTOMER_UID), some)));
  });

  it('blocks another customer from the same contacts, even in a small block', async () => {
    const other = verified(env, OTHER_CUSTOMER);

    await assertFails(getDocs(contactsById(other, ids.slice(0, 2))));
  });
});
