// Realtime Database holds only live positions (PLAN 6.1, §11 2026-12-16). Everything outside the
// three trees the rules open stays closed to everybody, at any depth, whatever the token claims;
// no claim of the token opens a tree, and nobody lists one.
import {
  assertFails,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  get,
  limitToFirst,
  orderByKey,
  push,
  query,
  ref,
  remove,
  runTransaction,
  set,
  update,
} from 'firebase/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createRealtimeEnv,
  DIST_A,
  KEY_A,
  locationPath,
  ORDER_KEY,
  oldPosition,
  position,
  seedRealtime,
  tracked,
  trackingPath,
} from './realtime-helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRealtimeEnv('attack-rtdb');
  // A staff mirror like the one the plan once had, so a read that slips through returns something.
  await seedRealtime(env, '/', {
    locations: { [DIST_A]: { [KEY_A]: { 'driver-a': oldPosition() } } },
    orderTracking: { [ORDER_KEY]: { 'driver-a': tracked({ ts: 1 }) } },
    staff: { [DIST_A]: { 'driver-a': 'driver', 'owner-a': 'owner' } },
  });
});

afterAll(async () => {
  await env.cleanup();
});

const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' } } as never;

const ACTORS: [string, () => RulesTestContext][] = [
  ['an anonymous visitor', () => env.unauthenticatedContext()],
  ['a customer', () => env.authenticatedContext('customer', google)],
  ['the driver the position belongs to', () => env.authenticatedContext('driver-a', google)],
  ['the owner of the distributor', () => env.authenticatedContext('owner-a', google)],
  [
    'someone whose token claims every role',
    () =>
      env.authenticatedContext('pretender', {
        admin: true,
        platformAdmin: true,
        role: 'owner',
        distributorId: DIST_A,
        email_verified: true,
        firebase: { sign_in_provider: 'google.com' },
      } as never),
  ],
];

const CLOSED_PATHS = [
  '/',
  'locations',
  `locations/${DIST_A}`,
  'orderTracking',
  'publishers',
  'staff',
  `staff/${DIST_A}`,
  `staff/${DIST_A}/driver-a`,
  'anything/else',
];

describe.each(ACTORS)('Realtime Database outside the open trees — %s', (_who, connect) => {
  it.each(CLOSED_PATHS)('cannot read %s', async (path) => {
    await assertFails(get(ref(connect().database(), path)));
  });

  it('cannot list a tree through a query', async () => {
    const db = connect().database();
    await assertFails(get(query(ref(db, `locations/${DIST_A}`), orderByKey(), limitToFirst(1))));
    await assertFails(get(query(ref(db, 'orderTracking'), limitToFirst(1))));
    await assertFails(get(query(ref(db, 'publishers'), limitToFirst(1))));
  });

  it.each(CLOSED_PATHS)('cannot write %s', async (path) => {
    const db = connect().database();
    await assertFails(set(ref(db, path), position()));
    await assertFails(update(ref(db, path), { lat: 0 }));
    await assertFails(remove(ref(db, path)));
  });

  it('cannot push, give itself a role or write a position of someone else', async () => {
    const db = connect().database();
    await assertFails(set(push(ref(db, `locations/${DIST_A}`)), position()));
    await assertFails(runTransaction(ref(db, `staff/${DIST_A}/pretender`), () => 'owner'));
    await assertFails(
      update(ref(db), {
        [`staff/${DIST_A}/pretender`]: 'owner',
        [locationPath(DIST_A, KEY_A, 'pretender')]: position(),
      }),
    );
    await assertFails(set(ref(db, locationPath(DIST_A, KEY_A, 'driver-a')), position()));
    await assertFails(set(ref(db, trackingPath(ORDER_KEY, 'driver-a')), tracked()));
  });
});

describe('Realtime Database outside the open trees — nothing changed', () => {
  it('keeps the old mirror exactly as it was seeded', async () => {
    let staff: unknown;
    await env.withSecurityRulesDisabled(async (context) => {
      staff = (await get(ref(context.database(), `staff/${DIST_A}`))).val();
    });
    expect(staff).toEqual({ 'driver-a': 'driver', 'owner-a': 'owner' });
  });
});
