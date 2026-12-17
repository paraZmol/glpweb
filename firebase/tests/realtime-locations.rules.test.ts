// PLAN 6.1 (§11 2026-12-16): the positions of the drivers in Realtime Database. A driver writes
// only its own entry, only where its pointer says, only with the shape the rules accept and
// stamped by the server; whoever holds the key of the distributor reads them, nobody lists them.
// Who gets the key (its active staff, never another distributor or a customer) is proved against
// Firestore in realtime-access.rules.test.ts.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  get,
  goOffline,
  limitToFirst,
  onDisconnect,
  orderByKey,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_ACCURACY_METERS,
  MAX_SPEED_METERS_PER_SECOND,
} from '../../src/domain/tracking/constants';
import {
  clearRealtime,
  createRealtimeEnv,
  DISCONNECTED_AT,
  DIST_A,
  DIST_B,
  googleDb,
  HOSTILE_SESSIONS,
  KEY_A,
  KEY_A_OLD,
  KEY_B,
  locationPath,
  oldPosition,
  ORPHANED_AT,
  pointerPath,
  position,
  publish,
  seedRealtime,
} from './realtime-helpers';

let env: RulesTestEnvironment;
const DRIVER = 'driver-a';
const OTHER = 'driver-a2';
const mine = locationPath(DIST_A, KEY_A, DRIVER);

beforeAll(async () => {
  env = await createRealtimeEnv('rtdb-locations');
});

beforeEach(async () => {
  await clearRealtime(env);
});

afterAll(async () => {
  await env.cleanup();
});

const as = (uid: string) => googleDb(env, uid);
const valueAt = async (path: string): Promise<unknown> => {
  let value: unknown;
  await env.withSecurityRulesDisabled(async (context) => {
    value = (await get(ref(context.database(), path))).val();
  });
  return value;
};

/** `uid` already published at `d/key` a minute ago, pointer included. */
async function seedPublished(uid: string, d = DIST_A, key = KEY_A, change = {}) {
  await seedRealtime(env, locationPath(d, key, uid), oldPosition(change));
  await seedRealtime(env, pointerPath(uid, 'location'), `${d}/${key}`);
}

describe('a driver publishes its own position', () => {
  it('with its pointer, in one write, stamped by the server', async () => {
    await assertSucceeds(publish(as(DRIVER), DRIVER));

    const stored = (await valueAt(mine)) as Record<string, unknown>;
    expect(stored.ts).toBeTypeOf('number');
    expect(await valueAt(pointerPath(DRIVER, 'location'))).toBe(`${DIST_A}/${KEY_A}`);
  });

  it('again once 2 s passed since the last one', async () => {
    await seedPublished(DRIVER);
    await assertSucceeds(set(ref(as(DRIVER), mine), position({ lat: -12.05 })));
  });

  it('without heading nor speed, and at the edges of every range', async () => {
    const { heading: _h, speed: _s, ...bare } = position();
    await assertSucceeds(publish(as(DRIVER), DRIVER, {}, bare));
    await seedPublished(OTHER);
    const edges = position({ lat: -90, lng: 180, accuracy: MAX_ACCURACY_METERS, heading: 0 });
    await assertSucceeds(
      set(ref(as(OTHER), locationPath(DIST_A, KEY_A, OTHER)), {
        ...edges,
        speed: MAX_SPEED_METERS_PER_SECOND,
        state: 'paused',
      }),
    );
  });

  it.each(['free', 'busy', 'paused'])('with the state %s', async (state) => {
    await assertSucceeds(publish(as(DRIVER), DRIVER, {}, position({ state })));
  });

  it('removes its own entry, and its pointer once the entry is gone', async () => {
    await seedPublished(DRIVER);
    await assertSucceeds(
      update(ref(as(DRIVER)), { [mine]: null, [pointerPath(DRIVER, 'location')]: null }),
    );
    expect(await valueAt(mine)).toBeNull();
  });
});

describe('a driver writes nothing but its own entry, where its pointer says', () => {
  it('refuses the entry of another account', async () => {
    await seedPublished(OTHER);
    await seedPublished(DRIVER);
    await assertFails(set(ref(as(DRIVER), locationPath(DIST_A, KEY_A, OTHER)), position()));
    await assertFails(remove(ref(as(DRIVER), locationPath(DIST_A, KEY_A, OTHER))));
    await assertFails(
      update(ref(as(DRIVER)), {
        [locationPath(DIST_A, KEY_A, OTHER)]: position(),
        [pointerPath(OTHER, 'location')]: `${DIST_A}/${KEY_A}`,
      }),
    );
  });

  it('refuses an entry without a pointer, or with a pointer elsewhere', async () => {
    await assertFails(set(ref(as(DRIVER), mine), position()));
    await assertFails(
      update(ref(as(DRIVER)), {
        [mine]: position(),
        [pointerPath(DRIVER, 'location')]: `${DIST_B}/${KEY_A}`,
      }),
    );
    await assertFails(
      update(ref(as(DRIVER)), {
        [mine]: position(),
        [pointerPath(DRIVER, 'location')]: `${DIST_A}/${KEY_B}`,
      }),
    );
  });

  it('refuses a second live entry: the pointer moves only once the old entry is gone', async () => {
    await seedPublished(DRIVER, DIST_A, KEY_A_OLD);
    await assertFails(publish(as(DRIVER), DRIVER));
    await assertFails(remove(ref(as(DRIVER), pointerPath(DRIVER, 'location'))));
    await assertSucceeds(
      update(ref(as(DRIVER)), {
        [locationPath(DIST_A, KEY_A_OLD, DRIVER)]: null,
        [mine]: position(),
        [pointerPath(DRIVER, 'location')]: `${DIST_A}/${KEY_A}`,
      }),
    );
  });

  it('keeps an entry once written, even if a pointer elsewhere is set later', async () => {
    await seedPublished(DRIVER);
    await assertFails(set(ref(as(DRIVER), pointerPath(DRIVER, 'location')), `${DIST_B}/${KEY_B}`));
    expect(await valueAt(pointerPath(DRIVER, 'location'))).toBe(`${DIST_A}/${KEY_A}`);
  });

  it.each([
    ['a distributor id with a space', 'dist a', KEY_A],
    ['a distributor id longer than 64', 'd'.repeat(65), KEY_A],
    ['a key that is too short', DIST_A, 'KeyA'],
    ['a key with a symbol', DIST_A, 'KeyA_000000000000000'],
  ])('refuses %s', async (_why, d, key) => {
    await assertFails(publish(as(DRIVER), DRIVER, { d, key }));
  });

  it.each([
    ['without the slash', `${DIST_A}${KEY_A}`],
    ['with a short key', `${DIST_A}/KeyA`],
    ['with the key cut short', `${DIST_A}/${KEY_A.slice(1)}`],
    ['with a symbol in the distributor', `dist a/${KEY_A}`],
    ['as a number', 12],
  ])('refuses a pointer %s', async (_why, pointer) => {
    await assertFails(set(ref(as(DRIVER), pointerPath(DRIVER, 'location')), pointer));
  });

  it('refuses any other field in the pointer, and the pointer of another account', async () => {
    await assertFails(set(ref(as(DRIVER), `publishers/${DRIVER}/extra`), 'x'));
    await assertFails(
      set(ref(as(DRIVER), `publishers/${DRIVER}`), { location: `${DIST_A}/${KEY_A}` }),
    );
    await assertFails(set(ref(as(DRIVER), pointerPath(OTHER, 'location')), `${DIST_A}/${KEY_A}`));
  });
});

describe('a position has the shape the rules accept', () => {
  const tryWrite = (data: Record<string, unknown>) => publish(as(DRIVER), DRIVER, {}, data);

  it.each(['lat', 'lng', 'accuracy', 'state', 'online', 'ts'])(
    'refuses one without %s',
    async (f) => {
      const { [f]: _gone, ...rest } = position();
      await assertFails(tryWrite(rest));
    },
  );

  it.each([
    ['a latitude past the pole', { lat: 90.0001 }],
    ['a latitude past the other pole', { lat: -91 }],
    ['a longitude past the date line', { lng: 180.0001 }],
    ['a longitude as text', { lng: '-77.04' }],
    ['an accuracy worse than 50 m', { accuracy: MAX_ACCURACY_METERS + 0.1 }],
    ['a negative accuracy', { accuracy: -1 }],
    ['a heading of a full turn', { heading: 360 }],
    ['a negative heading', { heading: -1 }],
    ['a speed past 100 m/s', { speed: MAX_SPEED_METERS_PER_SECOND + 0.1 }],
    ['a negative speed', { speed: -0.1 }],
    ['an unknown state', { state: 'offline' }],
    ['a state as a number', { state: 1 }],
    ['online as text', { online: 'true' }],
    ['a time chosen by the device', { ts: Date.now() }],
    ['a time in the future', { ts: Date.now() + 60_000 }],
    ['a field more', { name: 'Persona' }],
    ['a nested field more', { extra: { a: 1 } }],
  ])('refuses %s', async (_why, change) => {
    await assertFails(tryWrite(position(change)));
  });

  it('refuses a second write within 2 s', async () => {
    await assertSucceeds(publish(as(DRIVER), DRIVER));
    await assertFails(set(ref(as(DRIVER), mine), position({ lat: -12.05 })));
    await assertFails(update(ref(as(DRIVER), mine), { lat: -12.05, ts: serverTimestamp() }));
  });

  it('refuses moving the position, or saying it is online, without a new server time', async () => {
    await seedPublished(DRIVER);
    await assertFails(update(ref(as(DRIVER), mine), { lat: -12.05 }));
    await assertFails(update(ref(as(DRIVER), mine), { state: 'free' }));
    await assertFails(update(ref(as(DRIVER), mine), { online: true }));
    await seedPublished(OTHER, DIST_A, KEY_A, { online: false });
    await assertFails(update(ref(as(OTHER), locationPath(DIST_A, KEY_A, OTHER)), { online: true }));
  });

  it('lets the device be marked offline and nothing else, without a new time', async () => {
    await seedPublished(DRIVER);
    await assertFails(update(ref(as(DRIVER), mine), { online: false, lat: -12.05 }));
    await assertFails(update(ref(as(DRIVER), mine), { online: false, lng: -77.05 }));
    await assertFails(update(ref(as(DRIVER), mine), { online: false, accuracy: 20 }));
    await assertFails(update(ref(as(DRIVER), mine), { online: false, heading: 10 }));
    await assertFails(update(ref(as(DRIVER), mine), { online: false, speed: 9 }));
    await assertFails(update(ref(as(DRIVER), mine), { online: false, state: 'free' }));
    await assertSucceeds(update(ref(as(DRIVER), mine), { online: false }));
  });

  it('accepts the onDisconnect the app sets: online false, nothing else', async () => {
    await seedPublished(DRIVER);
    await assertSucceeds(onDisconnect(ref(as(DRIVER), mine)).update({ online: false }));
    await assertFails(onDisconnect(ref(as(DRIVER), mine)).update({ online: false, lat: 0 }));
  });
});

describe('who reads the positions', () => {
  beforeEach(async () => {
    await seedPublished(DRIVER);
    await seedPublished(OTHER);
    await seedPublished('driver-b', DIST_B, KEY_B);
  });

  it('whoever holds the key of the distributor: every entry under it, also with a limit', async () => {
    const all = await assertSucceeds(get(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`)));
    expect(Object.keys(all.val() as object).sort()).toEqual([DRIVER, OTHER]);
    await assertSucceeds(
      get(
        query(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`), orderByKey(), limitToFirst(100)),
      ),
    );
    await assertSucceeds(get(ref(as('dispatcher-a'), mine)));
  });

  it('nobody lists the keys of a distributor, nor every distributor', async () => {
    for (const uid of ['owner-a', DRIVER, 'customer', 'owner-b']) {
      await assertFails(get(ref(as(uid), `locations/${DIST_A}`)));
      await assertFails(
        get(query(ref(as(uid), `locations/${DIST_A}`), orderByKey(), limitToFirst(1))),
      );
      await assertFails(get(ref(as(uid), 'locations')));
      await assertFails(get(ref(as(uid), '/')));
    }
  });

  it('a wrong key finds nothing of the distributor', async () => {
    const wrong = await assertSucceeds(get(ref(as('owner-b'), `locations/${DIST_A}/${KEY_B}`)));
    expect(wrong.val()).toBeNull();
  });

  it('refuses a path whose key or distributor has another shape', async () => {
    await assertFails(get(ref(as('owner-a'), `locations/${DIST_A}/short`)));
    await assertFails(get(ref(as('owner-a'), `locations/dist a/${KEY_A}`)));
    await assertSucceeds(get(ref(as('owner-a'), `locations/seed-dist-a/${KEY_A}`)));
  });

  it.each(HOSTILE_SESSIONS)('refuses %s, even holding the key', async (_who, connect) => {
    await assertFails(get(ref(connect(env, 'owner-a'), `locations/${DIST_A}/${KEY_A}`)));
    await assertFails(get(ref(connect(env, DRIVER), mine)));
  });

  it.each(HOSTILE_SESSIONS)('refuses %s writing its own position', async (_who, connect) => {
    await assertFails(publish(connect(env, 'driver-new'), 'driver-new'));
  });

  it('a pointer is read by its own account only', async () => {
    await assertSucceeds(get(ref(as(DRIVER), `publishers/${DRIVER}`)));
    await assertFails(get(ref(as('owner-a'), `publishers/${DRIVER}`)));
    await assertFails(get(ref(as(DRIVER), 'publishers')));
  });
});

describe('removing the positions of others (§11 2026-12-16)', () => {
  it('nobody removes a live one, nor the whole key at once, not even the owner', async () => {
    await seedPublished(DRIVER);
    await seedPublished(OTHER);
    await assertFails(remove(ref(as('owner-a'), locationPath(DIST_A, KEY_A, DRIVER))));
    await assertFails(remove(ref(as(OTHER), locationPath(DIST_A, KEY_A, DRIVER))));
    await assertFails(remove(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`)));
    await assertFails(set(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`), null));
    await assertFails(
      update(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`), { [DRIVER]: null, [OTHER]: null }),
    );
    expect(Object.keys((await valueAt(`locations/${DIST_A}/${KEY_A}`)) as object)).toHaveLength(2);
  });

  it('whoever holds the key removes one disconnected for over 2 min (the owner after renewing it)', async () => {
    await seedPublished(DRIVER, DIST_A, KEY_A_OLD, { online: false });
    await seedPublished(OTHER, DIST_A, KEY_A_OLD);
    // Disconnected a minute ago: a short cut, not yet removable.
    await assertFails(remove(ref(as('owner-a'), locationPath(DIST_A, KEY_A_OLD, DRIVER))));
    await seedPublished(DRIVER, DIST_A, KEY_A_OLD, { online: false, ts: DISCONNECTED_AT() });
    await assertSucceeds(remove(ref(as('owner-a'), locationPath(DIST_A, KEY_A_OLD, DRIVER))));
    await assertFails(remove(ref(as('owner-a'), locationPath(DIST_A, KEY_A_OLD, OTHER))));
    // Its pointer names nothing now: the driver moves to the new key freely.
    await assertSucceeds(publish(as(DRIVER), DRIVER));
  });

  it('a connected one stays however long it went without writing, short of 12 h', async () => {
    await seedPublished(DRIVER, DIST_A, KEY_A, { ts: DISCONNECTED_AT() });
    await assertFails(remove(ref(as(OTHER), mine)));
  });

  it('nobody arms a removal on disconnect against an entry cut a moment ago', async () => {
    await seedPublished(DRIVER, DIST_A, KEY_A, { online: false });
    await assertFails(onDisconnect(ref(as(OTHER), mine)).remove());
    await assertFails(onDisconnect(ref(as(OTHER), mine)).set(null));
    await assertFails(
      onDisconnect(ref(as(OTHER), `locations/${DIST_A}/${KEY_A}`)).update({ [DRIVER]: null }),
    );
  });

  // The emulator checks an armed removal again when it fires: a driver back online stays.
  it.each([
    ['still disconnected: it goes', false, false],
    ['back online meanwhile: it stays', true, true],
  ])('a removal armed on disconnect against an entry, %s', async (_when, backOnline, stays) => {
    await seedPublished(DRIVER, DIST_A, KEY_A, { online: false, ts: DISCONNECTED_AT() });
    const armedBy = googleDb(env, `armed-by-${String(backOnline)}`);
    await assertSucceeds(onDisconnect(ref(armedBy, mine)).remove());
    if (backOnline) await seedRealtime(env, mine, position({ ts: Date.now() }));
    goOffline(armedBy);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect((await valueAt(mine)) !== null).toBe(stays);
  });

  it('whoever holds the key removes an orphaned one (12 h), even marked online', async () => {
    await seedPublished(DRIVER, DIST_A, KEY_A, { ts: Date.now() - 11 * 60 * 60 * 1000 });
    await assertFails(remove(ref(as(OTHER), mine)));
    await seedPublished(DRIVER, DIST_A, KEY_A, { ts: ORPHANED_AT() });
    await assertSucceeds(remove(ref(as(OTHER), mine)));
    expect(await valueAt(mine)).toBeNull();
  });

  it('but nobody writes there anything else than its own entry, and nobody removes a distributor', async () => {
    // Removable by others, yet never writable by them.
    await seedPublished(DRIVER, DIST_A, KEY_A, { online: false, ts: DISCONNECTED_AT() });
    await assertFails(set(ref(as('owner-a'), mine), position()));
    await assertFails(set(ref(as('owner-a'), `locations/${DIST_A}/${KEY_A}`), { x: position() }));
    await assertFails(remove(ref(as('owner-a'), `locations/${DIST_A}`)));
    await assertFails(remove(ref(as('owner-a'), 'locations')));
  });

  it.each(HOSTILE_SESSIONS)('refuses %s', async (_who, connect) => {
    await seedPublished(DRIVER, DIST_A, KEY_A, { ts: ORPHANED_AT(), online: false });
    await assertFails(remove(ref(connect(env, 'owner-a'), mine)));
  });
});
