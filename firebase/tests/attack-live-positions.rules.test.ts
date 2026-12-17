// Attacks on the live positions (PLAN 6.1, §11 2026-12-16) by a modified client that talks to
// both databases with the SDK. The design: a secret key per distributor, read but never listed
// (/locations/{d}/{key}/{uid}); a key per order that its driver writes when it sets out
// (orderTracking/{orderId} in Firestore, /orderTracking/{key}/{uid} in Realtime Database); a
// pointer per account (/publishers/{uid}). Each case is either refused, or pinned down as a known limit
// of rules without a server (PLAN §9 "Ubicaciones en Realtime Database sin servidor").
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  endAt,
  get,
  increment,
  limitToFirst,
  onDisconnect,
  orderByChild,
  orderByKey,
  query as rtdbQuery,
  ref,
  remove,
  serverTimestamp as rtdbNow,
  set,
  setPriority,
  setWithPriority,
  startAt,
  update,
} from 'firebase/database';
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
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CUSTOMER_UID,
  seedDoc,
  seedProfile,
  seedWorld,
  switchOff,
  trackingKeyPath,
  verified,
  WORLD,
} from './helpers';
import {
  contactPath,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  newOrderTracking,
  orderId,
  orderTrackingPath,
  OTHER_DRIVER,
  PAST,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  createRealtimeEnv,
  DISCONNECTED_AT,
  googleDb,
  locationPath,
  oldPosition,
  ORPHANED_AT,
  pointerPath,
  position,
  publish,
  publishTracking,
  seedRealtime,
  tracked,
  trackingPath,
} from './realtime-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const KEY_OF_A = 'AttackKeyA0000000000';
const KEY_OF_B = 'AttackKeyB0000000000';
const NEW_KEY_OF_A = 'AttackKeyA1111111111';
const MY_ORDER_KEY = 'AttackTrack000000001';
const THEIR_ORDER_KEY = 'AttackTrack000000002';
const OTHER_CUSTOMER = 'customer-2';
const MINE = orderId('atkMine');
const THEIRS = orderId('atkTheirs');

const as = (uid: string) => verified(env, uid);
const rtdb = (uid: string) => googleDb(env, uid);
const valueAt = async (path: string): Promise<unknown> => {
  let value: unknown;
  await env.withSecurityRulesDisabled(async (context) => {
    value = (await get(ref(context.database(), path))).val();
  });
  return value;
};
const keyDoc = (key: string, rotatedBy: string) => ({ key, rotatedAt: PAST, rotatedBy });
const trackingDoc = (key: string, driverUid: string, customerUid: string) =>
  newOrderTracking({ key, driverUid, customerUid, startedAt: PAST });
const trackingKeyOf = async (uid: string, id: string) =>
  (await getDoc(doc(as(uid), orderTrackingPath(A, id)))).data()?.key as string;

/** `uid` published at `d/key` a minute ago, pointer included. */
async function seedPublished(uid: string, d: string, key: string) {
  await seedRealtime(env, locationPath(d, key, uid), oldPosition());
  await seedRealtime(env, pointerPath(uid, 'location'), `${d}/${key}`);
}

/** `uid` tracks the order of `key`, a minute ago, pointer included. */
async function seedTracking(uid: string, key: string) {
  await seedRealtime(env, trackingPath(key, uid), tracked({ ts: Date.now() - 60_000 }));
  await seedRealtime(env, pointerPath(uid, 'tracking'), key);
}

beforeAll(async () => {
  env = await createRealtimeEnv('attack-live', { firestore: true });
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
  await seedDoc(env, trackingKeyPath(A), keyDoc(KEY_OF_A, 'owner-a'));
  await seedDoc(env, trackingKeyPath(B), keyDoc(KEY_OF_B, 'owner-b'));
  await seedDoc(env, trackingKeyPath(SUSPENDED), keyDoc('AttackKeyS0000000000', 'owner-suspended'));
  await seedOrder(env, MINE, storedOrder('onTheWay'));
  await seedDoc(
    env,
    orderTrackingPath(A, MINE),
    trackingDoc(MY_ORDER_KEY, 'driver-a', CUSTOMER_UID),
  );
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
    trackingDoc(THEIR_ORDER_KEY, OTHER_DRIVER, OTHER_CUSTOMER),
  );
  await seedPublished('driver-a', A, KEY_OF_A);
  await seedPublished(OTHER_DRIVER, A, KEY_OF_A);
  await seedPublished('driver-b', B, KEY_OF_B);
  await seedTracking('driver-a', MY_ORDER_KEY);
  await seedTracking(OTHER_DRIVER, THEIR_ORDER_KEY);
});

describe('listing or guessing keys', () => {
  it.each([CUSTOMER_UID, 'driver-a', 'owner-a', 'owner-b'])(
    'refuses %s every query that would reveal the keys of a distributor',
    async (uid) => {
      const db = rtdb(uid);
      const tree = ref(db, `locations/${A}`);
      await assertFails(get(rtdbQuery(tree, orderByKey(), startAt('A'), endAt('z'))));
      await assertFails(get(rtdbQuery(tree, orderByChild('driver-a/lat'), limitToFirst(1))));
      await assertFails(get(rtdbQuery(ref(db, 'orderTracking'), orderByChild('driverUid'))));
      await assertFails(get(rtdbQuery(ref(db, 'publishers'), orderByChild('location'))));
    },
  );

  it('a guessed key of the right shape finds nothing', async () => {
    for (const guess of ['AAAAAAAAAAAAAAAAAAAA', 'AttackKeyA0000000001', 'attackkeya0000000000']) {
      const found = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), `locations/${A}/${guess}`)));
      expect(found.val()).toBeNull();
      const tracking = await assertSucceeds(
        get(ref(rtdb(CUSTOMER_UID), trackingPath(guess, 'driver-a'))),
      );
      expect(tracking.val()).toBeNull();
    }
  });

  it('the pointer of a driver, which names its key, is read by that driver only', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-b', OTHER_DRIVER]) {
      await assertFails(get(ref(rtdb(uid), pointerPath('driver-a', 'location'))));
      await assertFails(get(ref(rtdb(uid), pointerPath('driver-a', 'tracking'))));
    }
  });

  it('Firestore hands out no key by a collection-group query', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'driver-b']) {
      await assertFails(getDocs(query(collectionGroup(as(uid), 'trackingKeys'), limit(10))));
      for (const group of ['orderContacts', 'orderTracking']) {
        await assertFails(
          getDocs(
            query(collectionGroup(as(uid), group), where('customerUid', '==', uid), limit(10)),
          ),
        );
      }
    }
  });

  it('a customer cannot look a tracking up by its key, nor list its own', async () => {
    const trackings = collection(as(CUSTOMER_UID), `distributors/${A}/orderTracking`);
    await assertFails(getDocs(query(trackings, where('key', '==', THEIR_ORDER_KEY), limit(1))));
    await assertFails(
      getDocs(query(trackings, where('customerUid', '==', CUSTOMER_UID), limit(50))),
    );
  });
});

describe('reading the positions of another distributor, or of a driver who does not carry your order', () => {
  it('the staff of B holds the key of B, which finds nothing under A', async () => {
    const key = (await assertSucceeds(getDoc(doc(as('owner-b'), trackingKeyPath(B))))).data()
      ?.key as string;
    await assertFails(getDoc(doc(as('owner-b'), trackingKeyPath(A))));
    const underA = await assertSucceeds(get(ref(rtdb('owner-b'), `locations/${A}/${key}`)));
    expect(underA.val()).toBeNull();
  });

  it('the key of an order reaches that order only, never the positions of the distributor', async () => {
    const key = await trackingKeyOf(CUSTOMER_UID, MINE);
    const fleet = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), `locations/${A}/${key}`)));
    expect(fleet.val()).toBeNull();
    const own = await get(ref(rtdb(CUSTOMER_UID), trackingPath(key, 'driver-a')));
    expect((own.val() as { online: boolean }).online).toBe(true);
  });

  it('a driver reads the key of the order it carries, not the one of its colleague', async () => {
    await assertSucceeds(getDoc(doc(as('driver-a'), orderTrackingPath(A, MINE))));
    await assertFails(getDoc(doc(as('driver-a'), orderTrackingPath(A, THEIRS))));
  });

  it('the office never gets the key of an order: it sees the drivers under /locations', async () => {
    for (const uid of ['owner-a', 'dispatcher-a']) {
      await assertFails(getDoc(doc(as(uid), orderTrackingPath(A, MINE))));
    }
  });

  it('the order itself never carries the tracking key', async () => {
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('atkInOrder'),
        order: newOrder(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
        contact: newContact(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
      }),
    );
  });
});

describe('writing or removing the position of someone else', () => {
  it('refuses writing the entry of another driver through the node of the key', async () => {
    const db = rtdb('driver-a');
    await assertFails(
      update(ref(db, `locations/${A}/${KEY_OF_A}`), { [OTHER_DRIVER]: position() }),
    );
    await assertFails(
      update(ref(db, `locations/${A}/${KEY_OF_A}`), {
        'driver-a': position(),
        [OTHER_DRIVER]: null,
      }),
    );
    await assertFails(set(ref(db, `locations/${A}/${KEY_OF_A}`), { 'driver-a': position() }));
  });

  it('refuses moving the pointer of another driver so its entry can be replaced', async () => {
    await assertFails(
      update(ref(rtdb('driver-a')), {
        [pointerPath(OTHER_DRIVER, 'location')]: null,
        [locationPath(A, KEY_OF_A, OTHER_DRIVER)]: null,
      }),
    );
  });

  it('refuses removing one entry among others, unless it is the own one', async () => {
    await assertFails(remove(ref(rtdb(CUSTOMER_UID), locationPath(A, KEY_OF_A, 'driver-a'))));
    await assertFails(remove(ref(rtdb(OTHER_DRIVER), locationPath(A, KEY_OF_A, 'driver-a'))));
    await assertSucceeds(remove(ref(rtdb(OTHER_DRIVER), locationPath(A, KEY_OF_A, OTHER_DRIVER))));
  });

  it('refuses writing the tracking entry of another driver', async () => {
    const entry = trackingPath(MY_ORDER_KEY, 'driver-a');
    await assertFails(
      publishTracking(rtdb(CUSTOMER_UID), CUSTOMER_UID, MY_ORDER_KEY, tracked(), 'driver-a'),
    );
    await assertFails(
      publishTracking(rtdb(OTHER_DRIVER), OTHER_DRIVER, MY_ORDER_KEY, tracked(), 'driver-a'),
    );
    await assertFails(update(ref(rtdb(CUSTOMER_UID), entry), { online: false }));
    await assertFails(remove(ref(rtdb(CUSTOMER_UID), entry)));
  });

  // §11 2026-12-16: nobody wipes the map at once any more; only an entry that is disconnected or
  // orphaned can be removed by someone else.
  it('refuses wiping every position of the distributor, even holding the key', async () => {
    await assertFails(remove(ref(rtdb('driver-a'), `locations/${A}/${KEY_OF_A}`)));
    await assertFails(remove(ref(rtdb('owner-a'), `locations/${A}/${KEY_OF_A}`)));
    await assertFails(
      update(ref(rtdb('driver-a'), `locations/${A}/${KEY_OF_A}`), { [OTHER_DRIVER]: null }),
    );
    expect(Object.keys((await valueAt(`locations/${A}/${KEY_OF_A}`)) as object)).toHaveLength(2);
  });

  it('removes only an entry of someone else disconnected for over 2 min or orphaned', async () => {
    const theirs = locationPath(A, KEY_OF_A, OTHER_DRIVER);
    await assertFails(remove(ref(rtdb('driver-a'), theirs)));
    await seedRealtime(env, `${theirs}/online`, false);
    // Cut a minute ago: neither now nor armed for later.
    await assertFails(remove(ref(rtdb('driver-a'), theirs)));
    await assertFails(onDisconnect(ref(rtdb('driver-a'), theirs)).remove());
    await seedRealtime(env, `${theirs}/ts`, DISCONNECTED_AT());
    await assertSucceeds(remove(ref(rtdb('driver-a'), theirs)));
    await seedPublished(OTHER_DRIVER, A, KEY_OF_A);
    await seedRealtime(env, `${theirs}/ts`, ORPHANED_AT());
    await assertSucceeds(remove(ref(rtdb('driver-a'), theirs)));
  });
});

describe('creating or renewing the key without being the owner', () => {
  const renew = (uid: string, d = A) =>
    setDoc(doc(as(uid), trackingKeyPath(d)), {
      key: NEW_KEY_OF_A,
      rotatedAt: serverTimestamp(),
      rotatedBy: uid,
    });

  it.each([
    ['the office', 'dispatcher-a'],
    ['a driver', 'driver-a'],
    ['a customer', CUSTOMER_UID],
    ['the owner of another distributor', 'owner-b'],
    ['a member switched off', 'driver-a-off'],
  ])('refuses %s renewing it', async (_who, uid) => {
    await assertFails(renew(uid));
  });

  it('refuses a renewal signed by someone else, or dated by the device', async () => {
    await assertFails(
      setDoc(doc(as('dispatcher-a'), trackingKeyPath(A)), {
        key: NEW_KEY_OF_A,
        rotatedAt: serverTimestamp(),
        rotatedBy: 'owner-a',
      }),
    );
    await assertFails(
      setDoc(doc(as('owner-a'), trackingKeyPath(A)), {
        key: NEW_KEY_OF_A,
        rotatedAt: PAST,
        rotatedBy: 'owner-a',
      }),
    );
  });

  it('refuses a customer creating it where it is missing, or a field written alone', async () => {
    await env.withSecurityRulesDisabled((context) =>
      deleteDoc(doc(context.firestore(), trackingKeyPath(B))),
    );
    await assertFails(renew(CUSTOMER_UID, B));
    await assertFails(renew('owner-a', B));
    await assertFails(updateDoc(doc(as('owner-a'), trackingKeyPath(A)), { key: NEW_KEY_OF_A }));
  });
});

describe('a member switched off, after the key is renewed', () => {
  beforeEach(async () => {
    await switchOff(as('owner-a'), 'owner-a', `distributors/${A}/members/driver-a`);
  });

  it('reads neither the new key nor any order contact', async () => {
    await assertFails(getDoc(doc(as('driver-a'), trackingKeyPath(A))));
    await assertFails(getDoc(doc(as('driver-a'), contactPath(A, MINE))));
  });

  it('cannot renew the key back to the one it knew, nor create it again', async () => {
    await assertFails(
      setDoc(doc(as('driver-a'), trackingKeyPath(A)), {
        key: KEY_OF_A,
        rotatedAt: serverTimestamp(),
        rotatedBy: 'driver-a',
      }),
    );
  });

  it('the new key moves the drivers away: under the old one it finds only its own entry', async () => {
    const renewed = (await getDoc(doc(as('owner-a'), trackingKeyPath(A)))).data()?.key as string;
    expect(renewed).not.toBe(KEY_OF_A);
    // The colleague moves to the new key, removing its old entry in the same write (the app's
    // way); the owner's app removes what was left disconnected.
    await assertSucceeds(
      update(ref(rtdb(OTHER_DRIVER)), {
        [locationPath(A, KEY_OF_A, OTHER_DRIVER)]: null,
        [locationPath(A, renewed, OTHER_DRIVER)]: position(),
        [pointerPath(OTHER_DRIVER, 'location')]: `${A}/${renewed}`,
      }),
    );
    const old = await assertSucceeds(get(ref(rtdb('driver-a'), `locations/${A}/${KEY_OF_A}`)));
    expect(Object.keys(old.val() as object)).toEqual(['driver-a']);
  });
});

describe('the tracking key of an order', () => {
  it('cannot be written apart from setting the order out, by anyone', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'dispatcher-a', 'driver-a']) {
      await assertFails(
        setDoc(
          doc(as(uid), orderTrackingPath(A, MINE)),
          newOrderTracking({ key: THEIR_ORDER_KEY, driverUid: uid, customerUid: CUSTOMER_UID }),
        ),
      );
    }
  });

  it('the contact carries no key, and cannot be given one', async () => {
    await assertFails(
      setDoc(doc(as(CUSTOMER_UID), contactPath(A, orderId('atkForeign'))), {
        ...newContact(OTHER_CUSTOMER, { trackingKey: MY_ORDER_KEY }),
      }),
    );
    await assertFails(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('atkKeyed'),
        order: newOrder(CUSTOMER_UID),
        contact: newContact(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
      }),
    );
  });

  // Known limit: the rules cannot check that a key is unique. A driver that learned the key of
  // an order (it carried it before) can set out with it again. Each account writes only its own
  // entry and each customer reads only the entry of its own order's driver, so this takes no
  // tracking over and shows nobody a position it could not read already.
  it('lets a driver set out with a key it knows (known limit), taking nothing over', async () => {
    const reused = orderId('atkReuse');
    await seedOrder(env, reused, storedOrder('assigned', { customerUid: CUSTOMER_UID }));
    await assertSucceeds(
      moveOrder(as('driver-a'), {
        id: reused,
        patch: { status: 'onTheWay', onTheWayAt: serverTimestamp() },
        entry: logEntry({
          from: 'assigned',
          to: 'onTheWay',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        tracking: newOrderTracking({ key: THEIR_ORDER_KEY, customerUid: CUSTOMER_UID }),
      }),
    );
    await assertFails(
      publishTracking(rtdb('driver-a'), 'driver-a', THEIR_ORDER_KEY, tracked(), OTHER_DRIVER),
    );
    expect(await valueAt(trackingPath(THEIR_ORDER_KEY, OTHER_DRIVER))).not.toBeNull();
  });
});

describe('shape, time and size of what is written', () => {
  it('refuses a time added to the stored one instead of the server time', async () => {
    const mine = locationPath(A, KEY_OF_A, 'driver-a');
    await assertFails(update(ref(rtdb('driver-a'), mine), { lat: -12.05, ts: increment(60_000) }));
    await assertFails(
      update(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY, 'driver-a')), {
        lat: -12.05,
        ts: increment(60_000),
      }),
    );
  });

  // A priority is stored and sent to every listener beside the value, and no field rule sees it:
  // up to 768 bytes of junk on each node unless the rules ask for none.
  describe('refuses a priority', () => {
    const big = 'x'.repeat(700);
    const junk = (value: unknown) => ({ '.value': value, '.priority': big });
    const mine = locationPath(A, KEY_OF_A, 'driver-a');
    const tracking = trackingPath(MY_ORDER_KEY, 'driver-a');
    const db = () => rtdb('driver-a');

    it('on a position', async () => {
      await assertFails(setWithPriority(ref(db(), mine), position(), big));
    });

    it('added to a stored position', async () => {
      await assertFails(setPriority(ref(db(), mine), big));
    });

    it.each(['lat', 'lng', 'accuracy', 'heading', 'speed', 'state', 'online'])(
      'on the %s of a position',
      async (field) => {
        const fresh = position();
        await assertFails(set(ref(db(), mine), { ...fresh, [field]: junk(fresh[field]) }));
      },
    );

    it('on the time of a position', async () => {
      await assertFails(set(ref(db(), mine), { ...position(), ts: junk(rtdbNow()) }));
    });

    it('on a tracking', async () => {
      await assertFails(setWithPriority(ref(db(), tracking), tracked(), big));
    });

    it.each(['lat', 'lng', 'accuracy', 'heading', 'speed', 'online'])(
      'on the %s of a tracking',
      async (field) => {
        const fresh = tracked();
        await assertFails(set(ref(db(), tracking), { ...fresh, [field]: junk(fresh[field]) }));
      },
    );

    it('on the time of a tracking', async () => {
      await assertFails(set(ref(db(), tracking), { ...tracked(), ts: junk(rtdbNow()) }));
    });

    it('on a pointer', async () => {
      await assertFails(
        setWithPriority(ref(db(), pointerPath('driver-a', 'location')), `${A}/${KEY_OF_A}`, big),
      );
      await assertFails(
        setWithPriority(ref(db(), pointerPath('driver-a', 'tracking')), MY_ORDER_KEY, big),
      );
    });
  });

  it('refuses an entry under a uid of another account, however long', async () => {
    await assertFails(
      publishTracking(rtdb(CUSTOMER_UID), CUSTOMER_UID, MY_ORDER_KEY, tracked(), 'x'.repeat(500)),
    );
  });

  it('refuses nested junk in any field', async () => {
    const mine = locationPath(A, KEY_OF_A, 'driver-a');
    for (const field of ['lat', 'state', 'online']) {
      await assertFails(update(ref(rtdb('driver-a'), mine), { [field]: { a: 1 }, ts: rtdbNow() }));
    }
    await assertFails(update(ref(rtdb('driver-a'), mine), { ts: { a: 1 } }));
  });
});

describe('flooding Realtime Database', () => {
  it('refuses two writes of the same entry within 2 s', async () => {
    await assertSucceeds(publish(rtdb('driver-x'), 'driver-x', { d: A, key: KEY_OF_A }));
    await assertFails(
      set(ref(rtdb('driver-x'), locationPath(A, KEY_OF_A, 'driver-x')), position()),
    );
  });

  it('refuses a second live entry per account, so space grows only with accounts', async () => {
    await assertSucceeds(
      publish(rtdb('driver-x'), 'driver-x', { d: A, key: 'Flood000000000000001' }),
    );
    await assertFails(publish(rtdb('driver-x'), 'driver-x', { d: A, key: 'Flood000000000000002' }));
    await assertFails(publish(rtdb('driver-x'), 'driver-x', { d: B, key: 'Flood000000000000001' }));
  });

  // Known limit (PLAN §9, App Check / Worker): removing the own entry has no gap, so a client
  // that removes and writes again publishes as often as it wants. Realtime Database bills no
  // writes; what it costs is the download of whoever listens under that key. Reading in a loop
  // costs the same and no rule can stop it, nor the 100 connections anyone may open.
  it('lets a client remove its entry and write it again at once (known limit)', async () => {
    const db = rtdb('driver-x');
    const mine = locationPath(A, KEY_OF_A, 'driver-x');
    await assertSucceeds(publish(db, 'driver-x', { d: A, key: KEY_OF_A }));
    for (let round = 0; round < 3; round += 1) {
      await assertSucceeds(remove(ref(db, mine)));
      await assertSucceeds(set(ref(db, mine), position()));
    }
  });
});

describe('a key the order no longer names, or a cancelled order', () => {
  /**
   * The order names OTHER_DRIVER and another key. The app cannot get there (the key is created
   * once, when the order sets out, and an order on the way is never reassigned): seeded by hand
   * to show that an old key reaches nothing beyond its own entries.
   */
  const NEXT_KEY = 'AttackTrack000000003';
  async function seedAnotherKey() {
    await seedOrder(
      env,
      MINE,
      storedOrder('onTheWay', { driverUid: OTHER_DRIVER, shiftId: shiftOf(OTHER_DRIVER) }),
    );
    await seedDoc(
      env,
      orderTrackingPath(A, MINE),
      trackingDoc(NEXT_KEY, OTHER_DRIVER, CUSTOMER_UID),
    );
    await seedRealtime(env, trackingPath(THEIR_ORDER_KEY, OTHER_DRIVER), null);
    await seedRealtime(env, pointerPath(OTHER_DRIVER, 'tracking'), null);
    await seedTracking(OTHER_DRIVER, NEXT_KEY);
  }

  it('the driver the order does not name gets neither its key nor the entry of its driver', async () => {
    await seedAnotherKey();
    await assertFails(getDoc(doc(as('driver-a'), orderTrackingPath(A, MINE))));
    await assertFails(get(ref(rtdb('driver-a'), `orderTracking/${NEXT_KEY}`)));
    await assertFails(
      publishTracking(rtdb('driver-a'), 'driver-a', NEXT_KEY, tracked(), OTHER_DRIVER),
    );
  });

  // Known limit: Realtime Database does not know who carries the order. Whoever holds an old key
  // still writes its own entry under it, which the customer does not read.
  it('the holder of an old key only touches its own entry under it (known limit)', async () => {
    await seedAnotherKey();
    await assertSucceeds(
      update(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY, 'driver-a')), tracked()),
    );
    expect(await valueAt(trackingPath(NEXT_KEY, OTHER_DRIVER))).not.toBeNull();
  });

  it('a cancelled order: the office has no key and removes nothing; the driver removes its own', async () => {
    await seedOrder(env, MINE, storedOrder('cancelled'));
    const entry = trackingPath(MY_ORDER_KEY, 'driver-a');
    await assertFails(getDoc(doc(as('dispatcher-a'), orderTrackingPath(A, MINE))));
    await assertFails(remove(ref(rtdb('dispatcher-a'), entry)));
    await assertFails(update(ref(rtdb(CUSTOMER_UID)), { [entry]: tracked() }));
    await assertSucceeds(
      update(ref(rtdb('driver-a')), { [entry]: null, [pointerPath('driver-a', 'tracking')]: null }),
    );
  });

  it('a tracking left behind is removed by its customer once orphaned', async () => {
    const entry = trackingPath(MY_ORDER_KEY, 'driver-a');
    await assertFails(remove(ref(rtdb(CUSTOMER_UID), entry)));
    await seedRealtime(env, `${entry}/ts`, ORPHANED_AT());
    await assertSucceeds(remove(ref(rtdb(CUSTOMER_UID), entry)));
  });
});

describe('a suspended distributor', () => {
  // PLAN 6.1: the key is the lock of the positions, so it works while read-only; Realtime
  // Database cannot know the distributor is suspended (PLAN §9). No shift opens while suspended.
  it('its staff still reads the key and publishes (known limit)', async () => {
    const key = (
      await assertSucceeds(getDoc(doc(as('driver-suspended'), trackingKeyPath(SUSPENDED))))
    ).data()?.key as string;
    await assertSucceeds(
      publish(rtdb('driver-suspended'), 'driver-suspended', { d: SUSPENDED, key }),
    );
  });

  it('but nobody outside its staff gets the key', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'driver-b']) {
      await assertFails(getDoc(doc(as(uid), trackingKeyPath(SUSPENDED))));
    }
  });
});
