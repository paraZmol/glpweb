// PLAN 6.1 and the criterion of phase 6 (§11 2026-12-16), across both databases: Realtime
// Database cannot read roles or orders, so who reaches a position is decided by who Firestore
// hands the key to. The positions of a distributor: its active staff (trackingKeys/current),
// cut off in the same request that switches someone off. The tracking of an order: whoever reads
// its contact (its customer, the office, the driver only while carrying it).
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
  newContact,
  newOrder,
  orderId,
  OTHER_DRIVER,
  PAST,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  shiftOf,
  storedContact,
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
  await seedDoc(env, contactPath(A, MINE), storedContact(CUSTOMER_UID, { trackingKey: ORDER_KEY }));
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
    contactPath(A, THEIRS),
    storedContact(OTHER_CUSTOMER, { trackingKey: OTHER_ORDER_KEY }),
  );
  await seedRealtime(env, locationPath(DIST_A, KEY, 'driver-a'), oldPosition());
  await seedRealtime(env, trackingPath(ORDER_KEY), tracked('driver-a', { ts: 1 }));
  await seedRealtime(env, trackingPath(OTHER_ORDER_KEY), tracked(OTHER_DRIVER, { ts: 1 }));
});

const readKey = (db: Db, d = A) => getDoc(doc(db, keyPath(d)));
/** A bounded query, as the app would send one: the rules still refuse it. */
const bounded = (reference: ReturnType<typeof collection>) => firestoreQuery(reference, limit(10));

describe('PLAN 6 criterion: a customer cannot read the position of a driver that does not carry its order', () => {
  it('its own order: its contact hands it the key, and the key the position of its driver', async () => {
    const contact = await assertSucceeds(getDoc(doc(as(CUSTOMER_UID), contactPath(A, MINE))));
    const key = contact.data()?.trackingKey as string;
    const position = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), trackingPath(key))));
    expect((position.val() as { driverUid: string }).driverUid).toBe('driver-a');
  });

  it('never the key of an order of someone else, so never the position of that driver', async () => {
    await assertFails(getDoc(doc(as(CUSTOMER_UID), contactPath(A, THEIRS))));
    await assertFails(getDocs(collection(as(CUSTOMER_UID), `distributors/${A}/orderContacts`)));
    await assertFails(
      getDocs(bounded(collection(as(CUSTOMER_UID), `distributors/${A}/orderContacts`))),
    );
  });

  it('never the key of the positions of the distributor', async () => {
    await assertFails(readKey(as(CUSTOMER_UID)));
    await assertFails(getDocs(collection(as(CUSTOMER_UID), `distributors/${A}/trackingKeys`)));
  });

  it('and Realtime Database lists nothing it could pick a key from', async () => {
    const db = rtdb(CUSTOMER_UID);
    await assertFails(get(ref(db, 'orderTracking')));
    await assertFails(get(query(ref(db, 'orderTracking'), limitToFirst(1))));
    await assertFails(get(ref(db, `locations/${DIST_A}`)));
    await assertFails(get(ref(db, 'locations')));
    await assertFails(get(ref(db, 'publishers')));
  });

  it('a driver that does not carry the order does not get its key either', async () => {
    await assertFails(getDoc(doc(as(OTHER_DRIVER), contactPath(A, MINE))));
    await assertFails(getDoc(doc(as('driver-b'), contactPath(A, MINE))));
  });

  it('once delivered, not even the driver that carried it reads the key again', async () => {
    await seedOrder(env, MINE, storedOrder('delivered'));
    await seedDoc(
      env,
      contactPath(A, MINE),
      storedContact(CUSTOMER_UID, { trackingKey: ORDER_KEY }),
    );
    await assertFails(getDoc(doc(as('driver-a'), contactPath(A, MINE))));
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

describe('the tracking key of an order', () => {
  const place = (contact: Record<string, unknown>, id = orderId('keyed')) =>
    placeOrder(as(CUSTOMER_UID), { id, order: newOrder(CUSTOMER_UID), contact });

  it('goes in the contact of an app order', async () => {
    await assertSucceeds(place(newContact(CUSTOMER_UID, { trackingKey: ORDER_KEY })));
  });

  it.each([
    ['too short', 'Track1'],
    ['with a symbol', 'Track_0000000000001'],
    ['not text', 20],
    ['null', null],
  ])('refuses a key %s', async (_why, trackingKey) => {
    await assertFails(place(newContact(CUSTOMER_UID, { trackingKey })));
  });

  it('refuses a field more beside the key', async () => {
    await assertFails(place(newContact(CUSTOMER_UID, { trackingKey: ORDER_KEY, note: 'x' })));
  });

  it('never in a phone order: it has no customer to follow it', async () => {
    const phone = (contact: Record<string, unknown>) =>
      placeOrder(as('dispatcher-a'), {
        id: orderId('phoneKey'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
        contact,
      });
    await assertFails(phone(newContact(null, { trackingKey: ORDER_KEY })));
    await assertSucceeds(phone(newContact(null)));
  });

  it('is never rewritten', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'driver-a']) {
      await assertFails(
        updateDoc(doc(as(uid), contactPath(A, MINE)), { trackingKey: OTHER_ORDER_KEY }),
      );
    }
  });
});
