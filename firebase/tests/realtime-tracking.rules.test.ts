// PLAN 6.1 and the criterion of phase 6 (§11 2026-12-16): the tracking of one order in Realtime
// Database. The driver carrying it publishes under the key it created when it set out, which
// only the order's customer and that driver read (realtime-access.rules.test.ts proves who they
// are). Each account writes only its own entry, /orderTracking/{key}/{uid}, and the customer
// reads only the entry of the driver its order names: nobody can take the tracking over.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  get,
  limitToFirst,
  onDisconnect,
  query,
  ref,
  remove,
  set,
  update,
} from 'firebase/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  clearRealtime,
  createRealtimeEnv,
  googleDb,
  HOSTILE_SESSIONS,
  ORDER_KEY,
  ORPHANED_AT,
  OTHER_ORDER_KEY,
  pointerPath,
  publishTracking,
  seedRealtime,
  tracked,
  trackingPath,
} from './realtime-helpers';

let env: RulesTestEnvironment;
const DRIVER = 'driver-a';
const NEXT_DRIVER = 'driver-a2';
const CUSTOMER = 'customer';
const node = trackingPath(ORDER_KEY, DRIVER);
const THIRD_ORDER_KEY = 'Track000000000000003';

beforeAll(async () => {
  env = await createRealtimeEnv('rtdb-tracking');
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

/** `uid` already tracks the order of `key`, a minute ago, pointer included. */
async function seedTracking(uid: string, key = ORDER_KEY, change = {}) {
  await seedRealtime(env, trackingPath(key, uid), tracked({ ts: Date.now() - 60_000, ...change }));
  await seedRealtime(env, pointerPath(uid, 'tracking'), key);
}

describe('the driver carrying an order publishes its tracking', () => {
  it('under its own uid, with its pointer, in one write', async () => {
    await assertSucceeds(publishTracking(as(DRIVER), DRIVER));
    expect(await valueAt(`${node}/online`)).toBe(true);
  });

  it('refuses the entry of another account, or one without its pointer', async () => {
    await assertFails(publishTracking(as(DRIVER), DRIVER, ORDER_KEY, tracked(), NEXT_DRIVER));
    await assertFails(set(ref(as(DRIVER), node), tracked()));
    await assertFails(
      update(ref(as(DRIVER)), {
        [node]: tracked(),
        [pointerPath(DRIVER, 'tracking')]: OTHER_ORDER_KEY,
      }),
    );
  });

  it('moves to its next order only once its entry of the last one is gone', async () => {
    await seedTracking(DRIVER);
    await assertFails(publishTracking(as(DRIVER), DRIVER, OTHER_ORDER_KEY));
    await assertSucceeds(
      update(ref(as(DRIVER)), {
        [node]: null,
        [trackingPath(OTHER_ORDER_KEY, DRIVER)]: tracked(),
        [pointerPath(DRIVER, 'tracking')]: OTHER_ORDER_KEY,
      }),
    );
  });

  it('a reassigned order: the next driver publishes beside the one it left, never over it', async () => {
    await seedTracking(DRIVER);
    await assertSucceeds(publishTracking(as(NEXT_DRIVER), NEXT_DRIVER));
    expect(await valueAt(`${trackingPath(ORDER_KEY, NEXT_DRIVER)}/online`)).toBe(true);
    expect(await valueAt(`${node}/online`)).toBe(true);
    await assertFails(remove(ref(as(NEXT_DRIVER), node)));
  });

  it('removes it on delivery, with its pointer', async () => {
    await seedTracking(DRIVER);
    await assertSucceeds(
      update(ref(as(DRIVER)), { [node]: null, [pointerPath(DRIVER, 'tracking')]: null }),
    );
    expect(await valueAt(node)).toBeNull();
  });

  it('refuses removing the pointer while its entry stands', async () => {
    await seedTracking(DRIVER);
    await assertFails(remove(ref(as(DRIVER), pointerPath(DRIVER, 'tracking'))));
  });

  it('refuses writing the pointer of another account', async () => {
    await assertFails(set(ref(as(CUSTOMER), pointerPath(DRIVER, 'tracking')), ORDER_KEY));
    await seedRealtime(env, pointerPath(DRIVER, 'tracking'), OTHER_ORDER_KEY);
    await assertFails(set(ref(as(CUSTOMER), pointerPath(DRIVER, 'tracking')), ORDER_KEY));
    await assertFails(remove(ref(as(CUSTOMER), pointerPath(DRIVER, 'tracking'))));
  });

  it.each([
    ['too short', 'Track1'],
    ['with a symbol', 'Track-0000000000001'],
  ])('refuses a key %s', async (_why, key) => {
    await assertFails(publishTracking(as(DRIVER), DRIVER, key));
    await assertFails(set(ref(as(DRIVER), pointerPath(DRIVER, 'tracking')), key));
  });
});

describe('a customer who holds the key cannot spoil the tracking (§11 2026-12-16)', () => {
  it('writes nothing in the entry of the driver, nor in an entry of its own', async () => {
    await seedTracking(DRIVER);
    await assertFails(update(ref(as(CUSTOMER), node), { lat: -12.1, online: false }));
    await assertFails(set(ref(as(CUSTOMER), node), tracked()));
    await assertFails(remove(ref(as(CUSTOMER), node)));
    await assertFails(update(ref(as(CUSTOMER), node), { online: false }));
  });

  it('whatever it writes under its own uid, the driver keeps publishing', async () => {
    await seedTracking(DRIVER);
    await assertSucceeds(publishTracking(as(CUSTOMER), CUSTOMER));
    await assertSucceeds(update(ref(as(DRIVER), node), tracked({ lat: -12.05 })));
    expect(await valueAt(`${node}/lat`)).toBe(-12.05);
  });
});

describe('a tracking has the shape the rules accept', () => {
  const tryWrite = (data: Record<string, unknown>) =>
    publishTracking(as(DRIVER), DRIVER, ORDER_KEY, data);

  it.each(['lat', 'lng', 'accuracy', 'online', 'ts'])('refuses one without %s', async (field) => {
    const { [field]: _gone, ...rest } = tracked();
    await assertFails(tryWrite(rest));
  });

  it.each([
    ['a latitude past the pole', { lat: 91 }],
    ['a longitude past the date line', { lng: -181 }],
    ['an accuracy worse than 50 m', { accuracy: 51 }],
    ['a heading of a full turn', { heading: 360 }],
    ['a speed past 100 m/s', { speed: 101 }],
    ['a state: the customer gets only the position', { state: 'busy' }],
    ['a time chosen by the device', { ts: Date.now() }],
    ['a field more', { phone: '900000000' }],
    ['a driver named in it', { driverUid: DRIVER }],
  ])('refuses %s', async (_why, change) => {
    await assertFails(tryWrite(tracked(change)));
  });

  it('refuses a second write within 2 s', async () => {
    await assertSucceeds(publishTracking(as(DRIVER), DRIVER));
    await assertFails(set(ref(as(DRIVER), node), tracked({ lat: -12.05 })));
  });

  it('lets the device be marked offline and nothing else', async () => {
    await seedTracking(DRIVER);
    await assertFails(update(ref(as(DRIVER), node), { online: false, lat: 0 }));
    await assertFails(update(ref(as(DRIVER), node), { lng: -77 }));
    await assertFails(update(ref(as(DRIVER), node), { online: false, lng: -77.05 }));
    await assertFails(update(ref(as(DRIVER), node), { online: false, accuracy: 20 }));
    await assertFails(update(ref(as(DRIVER), node), { online: false, heading: 10 }));
    await assertFails(update(ref(as(DRIVER), node), { online: false, speed: 9 }));
    await assertSucceeds(onDisconnect(ref(as(DRIVER), node)).update({ online: false }));
    await assertSucceeds(update(ref(as(DRIVER), node), { online: false }));
  });

  it('refuses saying it is online again without a new server time', async () => {
    await seedTracking(DRIVER, ORDER_KEY, { online: false });
    await assertFails(update(ref(as(DRIVER), node), { online: true }));
  });
});

describe('who reads a tracking', () => {
  beforeEach(async () => {
    await seedTracking(DRIVER);
    await seedTracking(NEXT_DRIVER, OTHER_ORDER_KEY);
  });

  it('whoever holds the key reads the entry of the driver it names', async () => {
    const mine = await assertSucceeds(get(ref(as(CUSTOMER), node)));
    expect((mine.val() as { online: boolean }).online).toBe(true);
  });

  it('nobody reads every entry of a key, nor lists the trackings', async () => {
    for (const uid of [CUSTOMER, DRIVER, 'owner-a']) {
      await assertFails(get(ref(as(uid), `orderTracking/${ORDER_KEY}`)));
      await assertFails(get(ref(as(uid), 'orderTracking')));
      await assertFails(get(query(ref(as(uid), 'orderTracking'), limitToFirst(1))));
    }
  });

  it('refuses a path with another shape', async () => {
    await assertFails(get(ref(as(CUSTOMER), trackingPath('order-1', DRIVER))));
  });

  it.each(HOSTILE_SESSIONS)('refuses %s, even holding the key', async (_who, connect) => {
    await assertFails(get(ref(connect(env, CUSTOMER), node)));
    await assertFails(publishTracking(connect(env, DRIVER), DRIVER, THIRD_ORDER_KEY));
  });
});

describe('removing a tracking', () => {
  it('nobody else removes a live one, not even the office', async () => {
    await seedTracking(DRIVER);
    for (const uid of ['dispatcher-a', CUSTOMER, NEXT_DRIVER]) {
      await assertFails(remove(ref(as(uid), node)));
    }
  });

  it('whoever holds the key removes an orphaned one (12 h), offline or not', async () => {
    await seedTracking(DRIVER, ORDER_KEY, { ts: Date.now() - 11 * 60 * 60 * 1000 });
    await assertFails(remove(ref(as(CUSTOMER), node)));
    await seedTracking(DRIVER, ORDER_KEY, { ts: ORPHANED_AT() });
    await assertSucceeds(remove(ref(as(CUSTOMER), node)));
    expect(await valueAt(node)).toBeNull();
  });

  it.each(HOSTILE_SESSIONS)('refuses %s', async (_who, connect) => {
    await seedTracking(DRIVER, ORDER_KEY, { ts: ORPHANED_AT() });
    await assertFails(remove(ref(connect(env, DRIVER), node)));
  });
});
