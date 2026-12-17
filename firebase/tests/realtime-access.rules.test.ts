// PLAN 6.1 and the criterion of phase 6 (§11 2026-12-16), across both databases: Realtime
// Database cannot read roles or orders, so who reaches a position is decided by who Firestore
// hands the key to. The positions of a distributor: its active staff (trackingKeys/current),
// cut off in the same request that switches someone off. The tracking of an order: its key is
// written by the driver when it sets out (orderTracking/{orderId}) and read only by the order's
// customer and that driver; the office never gets it.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, limitToFirst, query, ref } from 'firebase/database';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query as firestoreQuery,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_UID,
  CUSTOMER_UID,
  type Db,
  memberDoc,
  seedDoc,
  seedProfile,
  seedWorld,
  unverified,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  INACTIVE_DRIVER,
  logEntry,
  moveOrder,
  newOrderTracking,
  orderId,
  orderTrackingPath,
  OTHER_DRIVER,
  PAST,
  seedCatalog,
  seedDrivers,
  seedOrder,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  createRealtimeEnv,
  DIST_A,
  googleDb,
  locationPath,
  ORDER_KEY,
  OTHER_ORDER_KEY,
  oldPosition,
  seedRealtime,
  tracked,
  trackingPath,
} from './realtime-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const SUSPENDED = WORLD.suspended.d;
const OTHER_CUSTOMER = 'customer-2';
const KEY = 'LocKeyA0000000000000';
const NEW_KEY = 'LocKeyA1111111111111';

const MINE = orderId('mine');
const THEIRS = orderId('theirs');

const keyPath = (d: string) => `distributors/${d}/trackingKeys/current`;
const memberPath = (d: string, uid: string) => `distributors/${d}/members/${uid}`;
const as = (uid: string) => verified(env, uid);
const rtdb = (uid: string) => googleDb(env, uid);
const keyDoc = (change: Record<string, unknown> = {}) => ({
  key: KEY,
  rotatedAt: PAST,
  rotatedBy: 'owner-a',
  ...change,
});
const renewal = (uid: string, key = NEW_KEY) => ({
  key,
  rotatedAt: serverTimestamp(),
  rotatedBy: uid,
});
const stamp = () => ({ updatedAt: serverTimestamp() });
/** The tracking key of MINE as driver-a wrote it when it set out, long ago. */
const storedTracking = (change: Record<string, unknown> = {}) =>
  newOrderTracking({ key: ORDER_KEY, customerUid: CUSTOMER_UID, startedAt: PAST, ...change });
const trackingOf = (db: Db, id = MINE) => getDoc(doc(db, orderTrackingPath(A, id)));

beforeAll(async () => {
  env = await createRealtimeEnv('rtdb-access', { firestore: true });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearDatabase();
  await seedWorld(env);
  await seedProfile(env, OTHER_CUSTOMER);
  await seedCatalog(env, A);
  await seedDrivers(env);
  await seedDoc(env, keyPath(A), keyDoc());
  await seedDoc(env, keyPath(SUSPENDED), keyDoc({ rotatedBy: 'owner-suspended' }));
  // driver-a carries the customer's order; another driver carries the order of someone else.
  await seedOrder(env, MINE, storedOrder('onTheWay'));
  await seedDoc(env, orderTrackingPath(A, MINE), storedTracking());
  await seedOrder(
    env,
    THEIRS,
    storedOrder('onTheWay', {
      customerUid: OTHER_CUSTOMER,
      driverUid: OTHER_DRIVER,
      shiftId: shiftOf(OTHER_DRIVER),
    }),
  );
  await seedDoc(
    env,
    orderTrackingPath(A, THEIRS),
    storedTracking({ key: OTHER_ORDER_KEY, driverUid: OTHER_DRIVER, customerUid: OTHER_CUSTOMER }),
  );
  await seedRealtime(env, locationPath(DIST_A, KEY, 'driver-a'), oldPosition());
  await seedRealtime(env, trackingPath(ORDER_KEY, 'driver-a'), tracked({ ts: 1 }));
  await seedRealtime(env, trackingPath(OTHER_ORDER_KEY, OTHER_DRIVER), tracked({ ts: 1 }));
});

const readKey = (db: Db, d = A) => getDoc(doc(db, keyPath(d)));
/** A bounded query, as the app would send one: the rules still refuse it. */
const bounded = (reference: ReturnType<typeof collection>) => firestoreQuery(reference, limit(10));

describe('PLAN 6 criterion: a customer cannot read the position of a driver that does not carry its order', () => {
  it('its own order: the tracking key, and with it the entry of the driver its order names', async () => {
    const tracking = await assertSucceeds(trackingOf(as(CUSTOMER_UID)));
    const key = tracking.data()?.key as string;
    const order = await assertSucceeds(
      getDoc(doc(as(CUSTOMER_UID), `distributors/${A}/orders/${MINE}`)),
    );
    const driver = order.data()?.driverUid as string;
    const position = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), trackingPath(key, driver))));
    expect((position.val() as { online: boolean }).online).toBe(true);
  });

  it('never the tracking key of an order of someone else, so never that driver', async () => {
    await assertFails(trackingOf(as(CUSTOMER_UID), THEIRS));
    await assertFails(getDocs(collection(as(CUSTOMER_UID), `distributors/${A}/orderTracking`)));
    await assertFails(
      getDocs(bounded(collection(as(CUSTOMER_UID), `distributors/${A}/orderTracking`))),
    );
  });

  it('never the key of the positions of the distributor', async () => {
    await assertFails(readKey(as(CUSTOMER_UID)));
    await assertFails(getDocs(collection(as(CUSTOMER_UID), `distributors/${A}/trackingKeys`)));
  });

  it('and Realtime Database lists nothing it could pick a key from', async () => {
    const db = rtdb(CUSTOMER_UID);
    await assertFails(get(ref(db, 'orderTracking')));
    await assertFails(get(ref(db, `orderTracking/${OTHER_ORDER_KEY}`)));
    await assertFails(get(query(ref(db, 'orderTracking'), limitToFirst(1))));
    await assertFails(get(ref(db, `locations/${DIST_A}`)));
    await assertFails(get(ref(db, 'locations')));
    await assertFails(get(ref(db, 'publishers')));
  });

  it('a driver that does not carry the order does not get its key either', async () => {
    await assertFails(trackingOf(as(OTHER_DRIVER)));
    await assertFails(trackingOf(as('driver-b')));
  });
});

describe('who reads the tracking key of an order', () => {
  it('its customer and the driver who set out with it', async () => {
    await assertSucceeds(trackingOf(as(CUSTOMER_UID)));
    await assertSucceeds(trackingOf(as('driver-a')));
  });

  it.each([
    ['the owner', 'owner-a'],
    ['the office', 'dispatcher-a'],
    ['another customer', OTHER_CUSTOMER],
    ['the owner of another distributor', 'owner-b'],
    ['a platform admin', ADMIN_UID],
  ])('not %s: the office sees every driver under /locations', async (_who, uid) => {
    await assertFails(trackingOf(as(uid)));
  });

  it('before the driver sets out, the customer and the driver of the order may look', async () => {
    const early = orderId('early');
    await seedOrder(env, early, storedOrder('assigned', { customerUid: CUSTOMER_UID }));
    expect((await assertSucceeds(trackingOf(as(CUSTOMER_UID), early))).exists()).toBe(false);
    expect((await assertSucceeds(trackingOf(as('driver-a'), early))).exists()).toBe(false);
    await assertFails(trackingOf(as(OTHER_CUSTOMER), early));
    await assertFails(trackingOf(as('dispatcher-a'), early));
  });

  it('not a session that did not come in through Google', async () => {
    await assertFails(trackingOf(verifiedThrough(env, CUSTOMER_UID, 'password')));
    await assertFails(trackingOf(unverified(env, CUSTOMER_UID)));
  });
});

describe('who reads the key of the positions', () => {
  it.each(['owner-a', 'dispatcher-a', 'driver-a'])('its active staff: %s', async (uid) => {
    const read = await assertSucceeds(readKey(as(uid)));
    expect(read.data()?.key).toBe(KEY);
  });

  it('also while the distributor is read-only', async () => {
    await assertSucceeds(readKey(as('driver-suspended'), SUSPENDED));
  });

  it.each([
    ['a customer', CUSTOMER_UID],
    ['the owner of another distributor', 'owner-b'],
    ['a driver of another distributor', 'driver-b'],
    ['a platform admin', ADMIN_UID],
    ['a member switched off', INACTIVE_DRIVER],
  ])('not %s', async (_who, uid) => {
    await assertFails(readKey(as(uid)));
  });

  it('not a session that did not come in through Google', async () => {
    await assertFails(readKey(verifiedThrough(env, 'owner-a', 'password')));
    await assertFails(readKey(unverified(env, 'owner-a')));
    await assertFails(readKey(env.unauthenticatedContext().firestore()));
  });

  it('never as a list', async () => {
    await assertFails(
      getDocs(bounded(collection(as('owner-a'), `distributors/${A}/trackingKeys`))),
    );
  });
});

describe('creating the key when it is missing', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled((context) =>
      deleteDoc(doc(context.firestore(), keyPath(A))),
    );
  });

  const create = (uid: string, data: Record<string, unknown> = renewal(uid, KEY)) =>
    setDoc(doc(as(uid), keyPath(A)), data);

  it.each(['owner-a', 'dispatcher-a', 'driver-a'])('any active member: %s', async (uid) => {
    await assertSucceeds(create(uid));
  });

  it('also while the distributor is read-only', async () => {
    await env.withSecurityRulesDisabled((context) =>
      deleteDoc(doc(context.firestore(), keyPath(SUSPENDED))),
    );
    await assertSucceeds(
      setDoc(doc(as('driver-suspended'), keyPath(SUSPENDED)), renewal('driver-suspended', KEY)),
    );
  });

  it.each([CUSTOMER_UID, 'owner-b', INACTIVE_DRIVER, ADMIN_UID])('not %s', async (uid) => {
    await assertFails(create(uid));
  });

  it.each([
    ['a short key', { key: 'LocKey' }],
    ['a key with a symbol', { key: 'LocKey-0000000000000' }],
    ['a key that is not text', { key: 12 }],
    ['a date chosen by the device', { rotatedAt: PAST }],
    ['another author', { rotatedBy: 'owner-a' }],
    ['a field more', { note: 'x' }],
  ])('refuses %s', async (_why, change) => {
    await assertFails(create('driver-a', { ...renewal('driver-a', KEY), ...change }));
  });

  it('refuses one without a field', async () => {
    const { rotatedBy: _gone, ...rest } = renewal('driver-a', KEY);
    await assertFails(create('driver-a', rest));
  });

  it('refuses any other document there', async () => {
    await assertFails(
      setDoc(doc(as('owner-a'), `distributors/${A}/trackingKeys/other`), renewal('owner-a', KEY)),
    );
  });
});

describe('renewing the key', () => {
  const renew = (uid: string, d = A, key = NEW_KEY) =>
    setDoc(doc(as(uid), keyPath(d)), renewal(uid, key));

  it('the owner, to another key, also while read-only', async () => {
    await assertSucceeds(renew('owner-a'));
    await assertSucceeds(renew('owner-suspended', SUSPENDED));
  });

  it('never to the same key', async () => {
    await assertFails(renew('owner-a', A, KEY));
  });

  it.each(['dispatcher-a', 'driver-a', 'owner-b', ADMIN_UID])('not %s', async (uid) => {
    await assertFails(renew(uid));
  });

  it('nobody deletes it', async () => {
    await assertFails(deleteDoc(doc(as('owner-a'), keyPath(A))));
  });
});

describe('switching someone off renews the key in the same request', () => {
  const switchOff = (renewIt: boolean) => {
    const db = as('owner-a');
    const batch = writeBatch(db);
    batch.update(doc(db, memberPath(A, 'driver-a')), { active: false, ...stamp() });
    if (renewIt) batch.set(doc(db, keyPath(A)), renewal('owner-a'));
    return batch.commit();
  };

  it('refuses switching a driver off without renewing the key', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), memberPath(A, 'driver-a')), { active: false, ...stamp() }),
    );
    await assertFails(switchOff(false));
  });

  it('refuses a key renewed in an earlier request', async () => {
    await assertSucceeds(setDoc(doc(as('owner-a'), keyPath(A)), renewal('owner-a')));
    await assertFails(switchOff(false));
  });

  it('switches it off with the key renewed, and the driver no longer reads the key', async () => {
    await assertSucceeds(switchOff(true));
    await assertFails(readKey(as('driver-a')));
    const renewed = await getDoc(doc(as('owner-a'), keyPath(A)));
    expect(renewed.data()?.key).toBe(NEW_KEY);
  });

  it('creates the key when it was missing', async () => {
    await env.withSecurityRulesDisabled((context) =>
      deleteDoc(doc(context.firestore(), keyPath(A))),
    );
    await assertSucceeds(switchOff(true));
  });

  it('needs no key to switch someone back on or to change a role', async () => {
    await seedDoc(
      env,
      memberPath(A, 'driver-a'),
      memberDoc(A, 'driver-a', 'driver', { active: false, createdAt: PAST, updatedAt: PAST }),
    );
    const db = as('owner-a');
    await assertSucceeds(
      updateDoc(doc(db, memberPath(A, 'driver-a')), { active: true, ...stamp() }),
    );
    await assertSucceeds(
      updateDoc(doc(db, memberPath(A, 'driver-a')), { role: 'dispatcher', ...stamp() }),
    );
  });
});

describe('the driver writes the tracking key when it sets out (§11 2026-12-16)', () => {
  const SET_OUT = orderId('setOut');
  const NEXT_KEY = 'Track000000000000009';

  beforeEach(async () => {
    await seedOrder(env, SET_OUT, storedOrder('assigned', { customerUid: CUSTOMER_UID }));
  });

  const setOut = (
    uid: string,
    tracking: Record<string, unknown> | undefined,
    change: { id?: string; status?: string } = {},
  ) =>
    moveOrder(as(uid), {
      id: change.id ?? SET_OUT,
      patch: { status: change.status ?? 'onTheWay', onTheWayAt: serverTimestamp() },
      entry: logEntry({
        from: 'assigned',
        to: 'onTheWay',
        byUid: uid,
        byRole: 'driver',
        driverUid: 'driver-a',
      }),
      tracking,
    });
  const fresh = (change: Record<string, unknown> = {}) =>
    newOrderTracking({ customerUid: CUSTOMER_UID, ...change });

  it('in the same request that sets the order out', async () => {
    await assertSucceeds(setOut('driver-a', fresh()));
    const written = await trackingOf(as(CUSTOMER_UID), SET_OUT);
    expect(written.data()?.driverUid).toBe('driver-a');
  });

  it('setting out without it still works (a phone order has none)', async () => {
    await assertSucceeds(setOut('driver-a', undefined));
  });

  it('never apart from setting the order out', async () => {
    await assertFails(setDoc(doc(as('driver-a'), orderTrackingPath(A, SET_OUT)), fresh()));
    // MINE is already on the way: no request of now set it out.
    await assertFails(
      setDoc(doc(as('driver-a'), orderTrackingPath(A, MINE)), fresh({ key: NEXT_KEY })),
    );
  });

  it.each([
    ['another driver', OTHER_DRIVER],
    ['the office', 'dispatcher-a'],
    ['the customer', CUSTOMER_UID],
  ])('not by %s', async (_who, uid) => {
    await assertFails(setOut(uid, fresh({ driverUid: uid })));
  });

  it.each([
    ['naming another driver', { driverUid: OTHER_DRIVER }],
    ['naming another customer', { customerUid: OTHER_CUSTOMER }],
    ['without a customer', { customerUid: null }],
    ['with a short key', { key: 'Track1' }],
    ['with a key with a symbol', { key: 'Track_0000000000001' }],
    ['dated by the device', { startedAt: PAST }],
    ['with a field more', { note: 'x' }],
  ])('refuses one %s', async (_why, change) => {
    await assertFails(setOut('driver-a', fresh(change)));
  });

  it('refuses one without a field', async () => {
    const { startedAt: _gone, ...rest } = fresh();
    await assertFails(setOut('driver-a', rest));
  });

  it('never for a phone order: it has no customer to follow it', async () => {
    const phone = orderId('phoneOut');
    await seedOrder(env, phone, storedOrder('assigned', { customerUid: null }));
    await assertFails(setOut('driver-a', fresh({ customerUid: null }), { id: phone }));
  });

  it('a reassigned order: the next driver replaces it with a new key when it sets out', async () => {
    const again = orderId('again');
    await seedOrder(
      env,
      again,
      storedOrder('assigned', {
        customerUid: CUSTOMER_UID,
        driverUid: OTHER_DRIVER,
        shiftId: shiftOf(OTHER_DRIVER),
      }),
    );
    await seedDoc(env, orderTrackingPath(A, again), storedTracking());
    const next = (key: string) =>
      moveOrder(as(OTHER_DRIVER), {
        id: again,
        patch: { status: 'onTheWay', onTheWayAt: serverTimestamp() },
        entry: logEntry({
          from: 'assigned',
          to: 'onTheWay',
          byUid: OTHER_DRIVER,
          byRole: 'driver',
          driverUid: OTHER_DRIVER,
        }),
        entryLabel: `again${key.slice(-1)}`,
        tracking: fresh({ key, driverUid: OTHER_DRIVER }),
      });
    await assertFails(next(ORDER_KEY));
    await assertSucceeds(next(NEXT_KEY));
    await assertFails(trackingOf(as('driver-a'), again));
    await assertSucceeds(trackingOf(as(OTHER_DRIVER), again));
  });

  it('nobody deletes it', async () => {
    for (const uid of ['driver-a', CUSTOMER_UID, 'owner-a']) {
      await assertFails(deleteDoc(doc(as(uid), orderTrackingPath(A, MINE))));
    }
  });

  it('the contact never carries a key any more', async () => {
    await assertFails(
      updateDoc(doc(as('owner-a'), contactPath(A, MINE)), { trackingKey: OTHER_ORDER_KEY }),
    );
  });
});
