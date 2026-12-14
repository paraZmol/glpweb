// PLAN 4.6, user's decision of 2026-12-13 (§11): the rating is of the driver for the delivery and
// lives apart from the order, in ratings/{orderId}. Written once by the order's customer, for its
// delivered order, naming the order's driver; never changed. Read by that customer, the owner and
// the dispatcher; never by a driver (the one it is about or any other), nor by another
// distributor. Same conditions as ratingRefusal and readsRating in src/domain/orders/rating.ts.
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
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RATING_MAX, RATING_MIN } from '../../src/domain/orders/constants';
import { ORDER_STATUSES } from '../../src/domain/orders/status';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  without,
  WORLD,
} from './helpers';
import {
  newRating,
  OTHER_DRIVER,
  orderId,
  orderPath,
  ratingPath,
  seedCatalog,
  seedDrivers,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const OTHER_CUSTOMER = 'customer-2';
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
/** A delivered app order of the customer in A, delivered by driver-a, not rated yet. */
const DELIVERED = orderId('rateDeliv');
/** Same, already rated. */
const RATED = orderId('rateDone');
const PHONE = orderId('ratePhone');
const OF_OTHER = orderId('rateOther');
const IN_B = orderId('rateB');
const IN_SUSPENDED = orderId('rateSusp');

const as = (uid: string) => verified(env, uid);
const rate = (db: Db, data: Record<string, unknown>, id = DELIVERED, d = A) =>
  setDoc(doc(db, ratingPath(d, id)), data);
const read = (db: Db, id = RATED, d = A) => getDoc(doc(db, ratingPath(d, id)));
/** The query of the office: the latest, without those of the deliveries `uid` made. */
const listRatings = (uid: string, d = A, cap = 30) =>
  getDocs(
    query(
      collection(as(uid), `distributors/${d}/ratings`),
      where('driverUid', '!=', uid),
      orderBy('createdAt', 'desc'),
      limit(cap),
    ),
  );

/** A rating already stored, the rules off. */
const storedRating = (change: Record<string, unknown> = {}) =>
  newRating({ createdAt: PAST, ...change });

beforeAll(async () => {
  env = await createEnv('ratings');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedDrivers(env);
  await seedProfile(env, OTHER_CUSTOMER);
  await seedOrder(env, DELIVERED, storedOrder('delivered'));
  await seedOrder(env, RATED, storedOrder('delivered'));
  await seedDoc(env, ratingPath(A, RATED), storedRating());
  await seedOrder(
    env,
    PHONE,
    storedOrder('delivered', { origin: 'phone', customerUid: null, createdBy: 'owner-a' }),
  );
  await seedOrder(
    env,
    OF_OTHER,
    storedOrder('delivered', { customerUid: OTHER_CUSTOMER, createdBy: OTHER_CUSTOMER }),
  );
  await seedOrder(env, IN_B, storedOrder('delivered', { driverUid: 'driver-b' }), B);
  await seedOrder(
    env,
    IN_SUSPENDED,
    storedOrder('delivered', { driverUid: 'driver-suspended' }),
    SUSPENDED,
  );
});

describe('rating a delivery', () => {
  it(`lets its customer rate the delivery from ${RATING_MIN} to ${RATING_MAX}`, async () => {
    const second = orderId('rateSecond');
    await seedOrder(env, second, storedOrder('delivered'));
    await assertSucceeds(rate(as(CUSTOMER_UID), newRating({ score: RATING_MIN })));
    await assertSucceeds(rate(as(CUSTOMER_UID), newRating({ score: RATING_MAX }), second));
  });

  it.each([
    ['zero stars', { score: 0 }],
    ['six stars', { score: RATING_MAX + 1 }],
    ['a half star', { score: 3.5 }],
    ['the stars as text', { score: '5' }],
    ['no score', { score: undefined }],
    ['a comment (none is taken)', { comment: 'Muy amable' }],
    ['a field more', { orderId: DELIVERED }],
    ['a date in the past', { createdAt: PAST }],
    ['another customer named', { customerUid: OTHER_CUSTOMER }],
    ['another driver named', { driverUid: OTHER_DRIVER }],
    ['no driver named', { driverUid: null }],
  ])('refuses a rating with %s', async (_case, change) => {
    const data = newRating(change);
    if ('score' in change && change.score === undefined) delete data.score;
    await assertFails(rate(as(CUSTOMER_UID), data));
  });

  it.each(ORDER_STATUSES.filter((status) => status !== 'delivered'))(
    'refuses rating a %s order',
    async (status) => {
      const id = orderId(`rate${status}`);
      await seedOrder(env, id, storedOrder(status));
      const driverUid = status === 'pending' || status === 'cancelled' ? null : 'driver-a';
      await assertFails(rate(as(CUSTOMER_UID), newRating({ driverUid }), id));
    },
  );

  it.each([
    ['another customer', OTHER_CUSTOMER],
    ['the driver who delivered it', 'driver-a'],
    ['the owner', 'owner-a'],
    ['the dispatcher', 'dispatcher-a'],
  ])('refuses %s rating the delivery', async (_case, uid) => {
    await assertFails(rate(as(uid), newRating({ customerUid: uid })));
    await assertFails(rate(as(uid), newRating()));
  });

  it('refuses rating a phone order, which has no customer account', async () => {
    await assertFails(rate(as('owner-a'), newRating({ customerUid: 'owner-a' }), PHONE));
    await assertFails(rate(as(CUSTOMER_UID), newRating(), PHONE));
  });

  it("refuses a rating of an order that is not the customer's", async () => {
    await assertFails(rate(as(CUSTOMER_UID), newRating(), OF_OTHER));
  });

  it('refuses rating a delivered order that names no driver', async () => {
    // Cannot happen through the rules (delivering needs a driver); old or broken data might.
    const id = orderId('rateNoDriver');
    await seedOrder(env, id, storedOrder('delivered', { driverUid: null }));
    await assertFails(rate(as(CUSTOMER_UID), newRating({ driverUid: null }), id));
  });

  it('refuses a rating with no order behind it', async () => {
    await assertFails(rate(as(CUSTOMER_UID), newRating(), orderId('rateNone')));
  });

  it('refuses anyone without a session', async () => {
    await assertFails(rate(anonymous(env), newRating()));
  });

  it('rates also while the distributor is read-only (not a business write)', async () => {
    await assertSucceeds(
      rate(as(CUSTOMER_UID), newRating({ driverUid: 'driver-suspended' }), IN_SUSPENDED, SUSPENDED),
    );
  });

  it('rates also when the distributor blocked the account (PLAN 4.4)', async () => {
    await seedDoc(env, `distributors/${A}/blockedCustomers/${CUSTOMER_UID}`, {
      orderId: DELIVERED,
      blockedBy: 'owner-a',
      blockedAt: PAST,
      reason: null,
    });
    await assertSucceeds(rate(as(CUSTOMER_UID), newRating()));
  });
});

describe('once, never changed (glp-domain §6.9)', () => {
  it('refuses a second rating of the same delivery', async () => {
    await assertFails(rate(as(CUSTOMER_UID), newRating({ score: 1 }), RATED));
  });

  it.each([CUSTOMER_UID, 'owner-a', 'dispatcher-a', 'driver-a'])(
    'refuses %s changing or deleting a rating',
    async (uid) => {
      await assertFails(updateDoc(doc(as(uid), ratingPath(A, RATED)), { score: 5 }));
      await assertFails(updateDoc(doc(as(uid), ratingPath(A, RATED)), { driverUid: OTHER_DRIVER }));
      await assertFails(deleteDoc(doc(as(uid), ratingPath(A, RATED))));
    },
  );

  it('the order no longer takes a rating field', async () => {
    await assertFails(
      updateDoc(doc(as(CUSTOMER_UID), orderPath(A, DELIVERED)), {
        rating: 5,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('who reads a rating (user, 2026-12-13)', () => {
  it.each([
    ['the customer who gave it', CUSTOMER_UID],
    ['the owner', 'owner-a'],
    ['the dispatcher', 'dispatcher-a'],
  ])('lets %s read it', async (_case, uid) => {
    const found = await assertSucceeds(read(as(uid)));
    expect(found.data()?.score).toBe(4);
  });

  it.each([
    ['the driver it is about', 'driver-a'],
    ['another driver', OTHER_DRIVER],
    ['another customer', OTHER_CUSTOMER],
    ['the owner of another distributor', 'owner-b'],
    ['the dispatcher of another distributor', 'dispatcher-b'],
    ['the driver of another distributor', 'driver-b'],
  ])('never lets %s read it', async (_case, uid) => {
    await assertFails(read(as(uid)));
  });

  it('refuses anyone without a session', async () => {
    await assertFails(read(anonymous(env)));
  });

  it('refuses the driver a query of the ratings about it', async () => {
    await assertFails(
      getDocs(
        query(
          collection(as('driver-a'), `distributors/${A}/ratings`),
          where('driverUid', '==', 'driver-a'),
          limit(10),
        ),
      ),
    );
  });

  it.each(['owner-a', 'dispatcher-a'])('lets %s list the latest ratings', async (uid) => {
    const listed = await assertSucceeds(listRatings(uid));
    expect(listed.size).toBe(1);
  });

  it('refuses a list without a cap or past 50', async () => {
    await assertFails(getDocs(collection(as('owner-a'), `distributors/${A}/ratings`)));
    await assertFails(listRatings('owner-a', A, 51));
  });

  it.each([
    ['the driver', 'driver-a'],
    ['a customer', CUSTOMER_UID],
    ['the owner of another distributor', 'owner-b'],
  ])('refuses %s listing ratings', async (_case, uid) => {
    await assertFails(listRatings(uid));
  });

  it('refuses the customer listing even its own (it reads each by its order)', async () => {
    await assertFails(
      getDocs(
        query(
          collection(as(CUSTOMER_UID), `distributors/${A}/ratings`),
          where('customerUid', '==', CUSTOMER_UID),
          where('driverUid', '!=', CUSTOMER_UID),
          limit(10),
        ),
      ),
    );
  });

  it('the read-only distributor still shows its ratings to the office', async () => {
    await seedDoc(
      env,
      ratingPath(SUSPENDED, IN_SUSPENDED),
      storedRating({ driverUid: 'driver-suspended' }),
    );
    await assertSucceeds(read(as('owner-suspended'), IN_SUSPENDED, SUSPENDED));
    await assertFails(read(as('driver-suspended'), IN_SUSPENDED, SUSPENDED));
  });
});

describe('who made the delivery and is now in the office (user, 2026-12-14)', () => {
  const OF_OTHER_DRIVER = orderId('rateOtherDrv');

  beforeEach(async () => {
    await seedOrder(env, OF_OTHER_DRIVER, storedOrder('delivered', { driverUid: OTHER_DRIVER }));
    await seedDoc(env, ratingPath(A, OF_OTHER_DRIVER), storedRating({ driverUid: OTHER_DRIVER }));
  });

  const promote = (role: string) =>
    env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), `distributors/${A}/members/driver-a`), { role }),
    );

  it.each(['dispatcher', 'owner'])('as %s it never reads the rating it got', async (role) => {
    await promote(role);
    await assertFails(read(as('driver-a'), RATED));
    await assertFails(read(as('driver-a'), DELIVERED));
    await assertSucceeds(read(as('driver-a'), OF_OTHER_DRIVER));
  });

  it.each(['dispatcher', 'owner'])('as %s it lists only those of the others', async (role) => {
    await promote(role);
    const listed = await assertSucceeds(listRatings('driver-a'));
    expect(listed.docs.map((rating) => rating.id)).toEqual([OF_OTHER_DRIVER]);
  });

  it('refuses a list that could bring its own, even to who never delivered', async () => {
    await promote('dispatcher');
    for (const uid of ['driver-a', 'owner-a']) {
      await assertFails(
        getDocs(
          query(
            collection(as(uid), `distributors/${A}/ratings`),
            orderBy('createdAt', 'desc'),
            limit(30),
          ),
        ),
      );
    }
  });
});

describe('a rating not written yet', () => {
  it.each([
    ["the order's customer", CUSTOMER_UID],
    ['the owner', 'owner-a'],
    ['the dispatcher', 'dispatcher-a'],
  ])('reads as missing for %s', async (_case, uid) => {
    const found = await assertSucceeds(read(as(uid), DELIVERED));
    expect(found.exists()).toBe(false);
  });

  it.each([
    ['the driver who delivered it', 'driver-a'],
    ['another driver', OTHER_DRIVER],
    ['another customer', OTHER_CUSTOMER],
    ['the owner of another distributor', 'owner-b'],
  ])('is refused to %s: nobody else learns whether it was rated', async (_case, uid) => {
    await assertFails(read(as(uid), DELIVERED));
  });

  it('is refused for an order that does not exist, except to the office', async () => {
    await assertFails(read(as(CUSTOMER_UID), orderId('rateNone')));
    await assertSucceeds(read(as('owner-a'), orderId('rateNone')));
  });
});

describe('isolation between distributors', () => {
  it('refuses rating in A an order of B', async () => {
    await assertFails(rate(as(CUSTOMER_UID), newRating({ driverUid: 'driver-b' }), IN_B, A));
  });

  it('lets the customer rate in B its order of B, and A reads nothing of it', async () => {
    await assertSucceeds(rate(as(CUSTOMER_UID), newRating({ driverUid: 'driver-b' }), IN_B, B));
    await assertSucceeds(read(as('owner-b'), IN_B, B));
    await assertFails(read(as('owner-a'), IN_B, B));
    await assertFails(read(as('dispatcher-a'), IN_B, B));
    await assertFails(listRatings('owner-a', B));
  });

  it('refuses the owner of B listing the ratings of A', async () => {
    await assertFails(listRatings('owner-b', A));
  });
});

describe('shape of the stored rating', () => {
  it('takes exactly what the repository writes', async () => {
    await assertFails(rate(as(CUSTOMER_UID), without(newRating(), 'createdAt')));
    await assertFails(rate(as(CUSTOMER_UID), without(newRating(), 'driverUid')));
    await assertFails(rate(as(CUSTOMER_UID), without(newRating(), 'customerUid')));
  });
});
