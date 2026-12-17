// Attacks on the live positions (PLAN 6.1, §11 2026-12-16) by a modified client that talks to
// both databases with the SDK. The design: a secret key per distributor, read but never listed
// (/locations/{d}/{key}/{uid}); a key per order in its contact (/orderTracking/{key}); a pointer
// per account (/publishers/{uid}). Each case is either refused, or pinned down as a known limit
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
  newContact,
  newOrder,
  orderId,
  OTHER_DRIVER,
  PAST,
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
  googleDb,
  locationPath,
  oldPosition,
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

/** `uid` published at `d/key` a minute ago, pointer included. */
async function seedPublished(uid: string, d: string, key: string) {
  await seedRealtime(env, locationPath(d, key, uid), oldPosition());
  await seedRealtime(env, pointerPath(uid, 'location'), `${d}/${key}`);
}

/** `uid` tracks the order of `key`, a minute ago, pointer included. */
async function seedTracking(uid: string, key: string) {
  await seedRealtime(env, trackingPath(key), tracked(uid, { ts: Date.now() - 60_000 }));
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
    contactPath(A, MINE),
    storedContact(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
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
    contactPath(A, THEIRS),
    storedContact(OTHER_CUSTOMER, { trackingKey: THEIR_ORDER_KEY }),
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
      const tracking = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), trackingPath(guess))));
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
      await assertFails(
        getDocs(
          query(
            collectionGroup(as(uid), 'orderContacts'),
            where('customerUid', '==', uid),
            limit(10),
          ),
        ),
      );
    }
  });

  it('a customer cannot look a contact up by its tracking key', async () => {
    await assertFails(
      getDocs(
        query(
          collection(as(CUSTOMER_UID), `distributors/${A}/orderContacts`),
          where('trackingKey', '==', THEIR_ORDER_KEY),
          limit(1),
        ),
      ),
    );
  });

  it('its own contacts, through the query the app sends, carry only its own keys', async () => {
    const mine = await assertSucceeds(
      getDocs(
        query(
          collection(as(CUSTOMER_UID), `distributors/${A}/orderContacts`),
          where('customerUid', '==', CUSTOMER_UID),
          limit(50),
        ),
      ),
    );
    expect(mine.docs.map((d) => d.data().trackingKey as string)).toEqual([MY_ORDER_KEY]);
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
    const contact = await getDoc(doc(as(CUSTOMER_UID), contactPath(A, MINE)));
    const key = contact.data()?.trackingKey as string;
    const fleet = await assertSucceeds(get(ref(rtdb(CUSTOMER_UID), `locations/${A}/${key}`)));
    expect(fleet.val()).toBeNull();
    const own = await get(ref(rtdb(CUSTOMER_UID), trackingPath(key)));
    expect((own.val() as { driverUid: string }).driverUid).toBe('driver-a');
  });

  it('a driver reads the key of the order it carries, not the one of its colleague', async () => {
    await assertSucceeds(getDoc(doc(as('driver-a'), contactPath(A, MINE))));
    await assertFails(getDoc(doc(as('driver-a'), contactPath(A, THEIRS))));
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

  it('refuses writing a tracking that names another driver', async () => {
    await assertFails(
      publishTracking(rtdb(CUSTOMER_UID), CUSTOMER_UID, MY_ORDER_KEY, tracked('driver-a')),
    );
    await assertFails(
      publishTracking(rtdb(OTHER_DRIVER), OTHER_DRIVER, MY_ORDER_KEY, tracked('driver-a')),
    );
  });

  // Known limit (PLAN 6.1: "deleting the whole {key} node is open to whoever holds the key"):
  // any active member wipes the map until each driver publishes again (5 to 30 s).
  it('lets whoever holds the key of the distributor wipe every position (known limit)', async () => {
    await assertSucceeds(remove(ref(rtdb('driver-a'), `locations/${A}/${KEY_OF_A}`)));
    expect(await valueAt(`locations/${A}/${KEY_OF_A}`)).toBeNull();
    await assertSucceeds(publish(rtdb(OTHER_DRIVER), OTHER_DRIVER, { d: A, key: KEY_OF_A }));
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

  it('the new key moves the drivers away: under the old one it finds only what was left', async () => {
    const renewed = (await getDoc(doc(as('owner-a'), trackingKeyPath(A)))).data()?.key as string;
    expect(renewed).not.toBe(KEY_OF_A);
    // The owner's app clears the old key; the colleague moves to the new one.
    await assertSucceeds(remove(ref(rtdb('owner-a'), `locations/${A}/${KEY_OF_A}`)));
    await assertSucceeds(
      update(ref(rtdb(OTHER_DRIVER)), {
        [locationPath(A, renewed, OTHER_DRIVER)]: position(),
        [pointerPath(OTHER_DRIVER, 'location')]: `${A}/${renewed}`,
      }),
    );
    const old = await assertSucceeds(get(ref(rtdb('driver-a'), `locations/${A}/${KEY_OF_A}`)));
    expect(old.val()).toBeNull();
  });
});

describe('the tracking key of an order', () => {
  it('cannot be changed on a contact once written', async () => {
    for (const uid of [CUSTOMER_UID, 'owner-a', 'dispatcher-a', 'driver-a']) {
      await assertFails(
        updateDoc(doc(as(uid), contactPath(A, MINE)), { trackingKey: THEIR_ORDER_KEY }),
      );
    }
  });

  it('cannot be set on the contact of an order of someone else', async () => {
    await assertFails(
      setDoc(doc(as(CUSTOMER_UID), contactPath(A, orderId('atkForeign'))), {
        ...newContact(OTHER_CUSTOMER, { trackingKey: MY_ORDER_KEY }),
      }),
    );
  });

  // Known limit: the rules cannot check that a key is unique. Whoever knows the key of an order
  // (its customer, the office, a driver that carried it) can give it to a new order of its own,
  // even at another distributor; the driver of that order then takes the entry over. The screen
  // of the first customer hides a driver its order does not name (shownTracking), so this only
  // blanks that tracking. Nobody learns a position it could not read already.
  it('lets a customer reuse a key it knows on a new order (known limit)', async () => {
    await assertSucceeds(
      placeOrder(as(CUSTOMER_UID), {
        id: orderId('atkReuse'),
        order: newOrder(CUSTOMER_UID),
        contact: newContact(CUSTOMER_UID, { trackingKey: THEIR_ORDER_KEY }),
      }),
    );
  });
});

describe('shape, time and size of what is written', () => {
  it('refuses a time added to the stored one instead of the server time', async () => {
    const mine = locationPath(A, KEY_OF_A, 'driver-a');
    await assertFails(update(ref(rtdb('driver-a'), mine), { lat: -12.05, ts: increment(60_000) }));
    await assertFails(
      update(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY)), {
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
    const tracking = trackingPath(MY_ORDER_KEY);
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
      await assertFails(setWithPriority(ref(db(), tracking), tracked('driver-a'), big));
    });

    it.each(['driverUid', 'lat', 'lng', 'accuracy', 'heading', 'speed', 'online'])(
      'on the %s of a tracking',
      async (field) => {
        const fresh = tracked('driver-a');
        await assertFails(set(ref(db(), tracking), { ...fresh, [field]: junk(fresh[field]) }));
      },
    );

    it('on the time of a tracking', async () => {
      await assertFails(set(ref(db(), tracking), { ...tracked('driver-a'), ts: junk(rtdbNow()) }));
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

  it('refuses a uid of another account as the writer, however long', async () => {
    await assertFails(
      publishTracking(rtdb(CUSTOMER_UID), CUSTOMER_UID, MY_ORDER_KEY, tracked('x'.repeat(5000))),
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

describe('an order reassigned or cancelled', () => {
  // Known limit (PLAN §9): a driver keeps the key of an order it carried until the order ends.
  /** The order went to OTHER_DRIVER, who took its tracking over a minute ago. */
  async function reassign() {
    await seedRealtime(env, trackingPath(THEIR_ORDER_KEY), null);
    await seedTracking(OTHER_DRIVER, MY_ORDER_KEY);
  }

  it('the driver the order left still reads the key it had, and so the next driver (known limit)', async () => {
    await reassign();
    await seedOrder(
      env,
      MINE,
      storedOrder('onTheWay', { driverUid: OTHER_DRIVER, shiftId: shiftOf(OTHER_DRIVER) }),
    );
    await seedDoc(
      env,
      contactPath(A, MINE),
      storedContact(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
    );
    await assertFails(getDoc(doc(as('driver-a'), contactPath(A, MINE))));
    const seen = await assertSucceeds(get(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY))));
    expect((seen.val() as { driverUid: string }).driverUid).toBe(OTHER_DRIVER);
  });

  // Known limit: Realtime Database does not know who carries the order now. The driver it left
  // can take the entry back or remove it; the customer's screen shows only the driver the order
  // names (shownTracking), so this blanks the tracking but shows no one else.
  it('the driver the order left can take the entry back or remove it (known limit)', async () => {
    await reassign();
    await assertSucceeds(
      update(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY)), tracked('driver-a')),
    );
    await assertSucceeds(remove(ref(rtdb('driver-a'), trackingPath(MY_ORDER_KEY))));
  });

  it('a cancelled order: the office removes its tracking, and the customer cannot write one', async () => {
    await seedOrder(env, MINE, storedOrder('cancelled'));
    await seedDoc(
      env,
      contactPath(A, MINE),
      storedContact(CUSTOMER_UID, { trackingKey: MY_ORDER_KEY }),
    );
    await assertSucceeds(getDoc(doc(as('dispatcher-a'), contactPath(A, MINE))));
    await assertSucceeds(remove(ref(rtdb('dispatcher-a'), trackingPath(MY_ORDER_KEY))));
    await assertFails(
      update(ref(rtdb(CUSTOMER_UID)), { [trackingPath(MY_ORDER_KEY)]: tracked('driver-a') }),
    );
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
