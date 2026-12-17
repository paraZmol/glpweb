// Shared pieces of the Realtime Database rules tests (PLAN 6.1, §11 2026-12-16): sessions,
// positions as the repository writes them, and the multi-path writes that publish them.
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ref, serverTimestamp, set, update } from 'firebase/database';
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { emailOf } from './helpers';

export type RealtimeDb = ReturnType<RulesTestContext['database']>;

// The mutation runs (scripts/mutate-rules.mjs, scripts/mutate-database-rules.mjs) point these
// at a broken copy of the rules and at emulator projects of their own.
const RULES_FILE = process.env.RULES_FILE ?? 'firebase/firestore.rules';
const DATABASE_RULES_FILE = process.env.DATABASE_RULES_FILE ?? 'firebase/database.rules.json';
const PROJECT_PREFIX = process.env.RULES_PROJECT_PREFIX ?? 'demo-glpweb';

/**
 * Each test file gets its own emulator project (and so its own database namespace). With
 * `firestore`, the same project holds both databases, for the tests that cross them.
 */
export function createRealtimeEnv(
  suffix: string,
  { firestore = false } = {},
): Promise<RulesTestEnvironment> {
  const ports = emulatorPorts();
  return initializeTestEnvironment({
    projectId: `${PROJECT_PREFIX}-${suffix}`,
    database: {
      rules: readFileSync(DATABASE_RULES_FILE, 'utf8'),
      host: EMULATOR_HOST,
      port: ports.database,
    },
    ...(firestore
      ? {
          firestore: {
            rules: readFileSync(RULES_FILE, 'utf8'),
            host: EMULATOR_HOST,
            port: ports.firestore,
          },
        }
      : {}),
  });
}

const tokenOf = (uid: string, provider: string, emailVerified: boolean) =>
  ({
    email: emailOf(uid),
    email_verified: emailVerified,
    firebase: { sign_in_provider: provider, identities: {} },
  }) as never;

/** A session as the app starts them: through Google, with a confirmed e-mail. */
export function googleDb(env: RulesTestEnvironment, uid: string): RealtimeDb {
  return env.authenticatedContext(uid, tokenOf(uid, 'google.com', true)).database();
}

/** Sessions the app never starts, on the same uid: each must be refused what Google gets. */
export const HOSTILE_SESSIONS: [string, (env: RulesTestEnvironment, uid: string) => RealtimeDb][] =
  [
    [
      'a password session',
      (env, uid) => env.authenticatedContext(uid, tokenOf(uid, 'password', true)).database(),
    ],
    [
      'a Google session without a verified e-mail',
      (env, uid) => env.authenticatedContext(uid, tokenOf(uid, 'google.com', false)).database(),
    ],
    [
      'an anonymous session',
      (env, uid) => env.authenticatedContext(uid, tokenOf(uid, 'anonymous', false)).database(),
    ],
    ['a custom token', (env, uid) => env.authenticatedContext(uid).database()],
    ['no session', (env) => env.unauthenticatedContext().database()],
  ];

/** Distributor ids and keys with the shape of an automatic id (20 letters and digits). */
export const DIST_A = 'DistA000000000000000';
export const DIST_B = 'DistB000000000000000';
export const KEY_A = 'KeyA0000000000000000';
export const KEY_A_OLD = 'KeyAold0000000000000';
export const KEY_B = 'KeyB0000000000000000';
export const ORDER_KEY = 'Track000000000000001';
export const OTHER_ORDER_KEY = 'Track000000000000002';

export const locationPath = (d: string, key: string, uid: string) => `locations/${d}/${key}/${uid}`;
export const trackingPath = (key: string, uid: string) => `orderTracking/${key}/${uid}`;
export const pointerPath = (uid: string, field: 'location' | 'tracking') =>
  `publishers/${uid}/${field}`;

/** A position as the repository writes it, stamped by the server. */
export function position(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    lat: -12.0464,
    lng: -77.0428,
    accuracy: 8,
    heading: 90,
    speed: 4.5,
    state: 'busy',
    online: true,
    ts: serverTimestamp(),
    ...change,
  };
}

/** The tracking of an order as the repository writes it (the uid is in the path). */
export function tracked(change: Record<string, unknown> = {}): Record<string, unknown> {
  const { state: _state, ...rest } = position();
  return { ...rest, ...change };
}

/** 12 h and a minute ago: an orphaned entry (ORPHAN_AFTER_SECONDS) anyone with the key removes. */
export const ORPHANED_AT = () => Date.now() - 12 * 60 * 60 * 1000 - 60_000;

/**
 * 3 min ago: an entry disconnected for longer than OFFLINE_REMOVABLE_AFTER_SECONDS (2 min), which
 * anyone with the key removes once it is offline.
 */
export const DISCONNECTED_AT = () => Date.now() - 3 * 60 * 1000;

/** A position written long enough ago for the next write to pass the 2 s gap. */
export const oldPosition = (change: Record<string, unknown> = {}) =>
  position({ ts: Date.now() - 60_000, ...change });

/** The first position of `uid` there, with its pointer, in one write (the app's way). */
export function publish(
  db: RealtimeDb,
  uid: string,
  where: { d?: string; key?: string } = {},
  data: Record<string, unknown> = position(),
): Promise<void> {
  const d = where.d ?? DIST_A;
  const key = where.key ?? KEY_A;
  return update(ref(db), {
    [locationPath(d, key, uid)]: data,
    [pointerPath(uid, 'location')]: `${d}/${key}`,
  });
}

/** The tracking of an order by `uid`, with its pointer, in one write; `entryOf` names the entry. */
export function publishTracking(
  db: RealtimeDb,
  uid: string,
  key: string = ORDER_KEY,
  data: Record<string, unknown> = tracked(),
  entryOf: string = uid,
): Promise<void> {
  return update(ref(db), {
    [trackingPath(key, entryOf)]: data,
    [pointerPath(uid, 'tracking')]: key,
  });
}

/** Writes with the rules off. */
export async function seedRealtime(
  env: RulesTestEnvironment,
  path: string,
  data: unknown,
): Promise<void> {
  await env.withSecurityRulesDisabled((context) => set(ref(context.database(), path), data));
}

/** Empties the whole database, the rules off. */
export function clearRealtime(env: RulesTestEnvironment): Promise<void> {
  return seedRealtime(env, '/', null);
}
