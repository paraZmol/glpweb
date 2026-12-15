// Admin access to the emulators of the lane for browser tests: accounts a test creates for
// itself and the state the database ended in. Emulators only: the `owner` bearer is the
// emulator's admin token and means nothing anywhere else. EVERYTHING HERE IS INVENTED.
import { randomUUID } from 'node:crypto';
import type { TestInfo } from '@playwright/test';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../../scripts/lane-ports.mjs';
import {
  googleIdOf,
  SEED_PRIVACY_VERSION,
  SEED_TERMS_VERSION,
  type SeedUser,
} from '../../seed/data';

const ADMIN_HEADERS = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const NOT_FOUND = 404;
const TAG_RANDOM_LENGTH = 8;
const AUTO_ID_LENGTH = 20;
/** A version no account can hold any more: whoever has it must accept again. */
const OUTDATED_VERSION = '0.0';
/** Follows the fake pattern 9000000xx of the seed. */
const TEST_PHONE = '900000099';

const authUrl = (path: string) => `http://${EMULATOR_HOST}:${emulatorPorts().auth}${path}`;
const documentUrl = (path: string) =>
  `http://${EMULATOR_HOST}:${emulatorPorts().firestore}/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents/${path}`;

async function adminRequest(url: string, method: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: ADMIN_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function mustSucceed(response: Response, what: string): Promise<unknown> {
  if (!response.ok) throw new Error(`${what} → ${response.status} ${await response.text()}`);
  return response.json();
}

/** Lower-case and safe in an e-mail, a document id and a link: unique per test and repetition. */
export function uniqueTag(testInfo: TestInfo): string {
  const random = randomUUID().replaceAll('-', '').slice(0, TAG_RANDOM_LENGTH);
  return `${testInfo.project.name}-${random}`;
}

/**
 * A document id with the shape of an automatic one (20 letters and digits, what the rules
 * accept), starting with a short readable prefix. All the rest is random: an id cut out of a
 * tag keeps mostly the name of the project, and two tests that draw the same id overwrite each
 * other's documents.
 */
export function uniqueAutoId(prefix: string): string {
  return `${prefix}${randomUUID().replaceAll('-', '')}`.slice(0, AUTO_ID_LENGTH);
}

// ------------------------------------------------------------------------------ Firestore ---

type FirestoreValue = Record<string, unknown>;

function encode(value: unknown): FirestoreValue {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
}

function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
}

function decode(value: FirestoreValue): unknown {
  if ('nullValue' in value) return null;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('arrayValue' in value) {
    const { values = [] } = value.arrayValue as { values?: FirestoreValue[] };
    return values.map(decode);
  }
  if ('mapValue' in value) {
    const { fields = {} } = value.mapValue as { fields?: Record<string, FirestoreValue> };
    return decodeFields(fields);
  }
  // stringValue, booleanValue, doubleValue, timestampValue (as its ISO text)…
  return Object.values(value)[0];
}

function decodeFields(fields: Record<string, FirestoreValue>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value)]));
}

/** Writes a document with the security rules bypassed, like the seed does. */
export async function writeDocument(path: string, data: Record<string, unknown>): Promise<void> {
  const response = await adminRequest(documentUrl(path), 'PATCH', { fields: encodeFields(data) });
  await mustSucceed(response, `Firestore emulator PATCH ${path}`);
}

/**
 * Changes only the named fields of a document that exists, with the security rules bypassed:
 * `writeDocument` would replace the whole document.
 */
export async function patchDocument(path: string, data: Record<string, unknown>): Promise<void> {
  const mask = Object.keys(data)
    .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
    .join('&');
  const url = `${documentUrl(path)}?${mask}&currentDocument.exists=true`;
  const response = await adminRequest(url, 'PATCH', { fields: encodeFields(data) });
  await mustSucceed(response, `Firestore emulator PATCH ${path}`);
}

// ------------------------------------------------------------------------------- Finder ---

/** Distributors the running test made visible in the search (approved and taking orders). */
const listedByThisTest = new Set<string>();

/**
 * Marks a distributor of the running test as visible in the search, so it leaves the search when
 * the test ends (`leaveTheFinderAsFound`, run by the `test` of `actors.ts`). The search reads
 * the first 50 visible distributors in id order (PLAN 2.11, "Sin cerrar" 3): distributors that
 * stayed visible after their test pushed the seeded ones out of it after a few runs on the same
 * emulators, and every spec that searches started to fail.
 */
export function listedInFinder(distributorId: string): void {
  listedByThisTest.add(distributorId);
}

/**
 * Takes out of the search every distributor the test that just ended listed in it: it stops
 * taking orders, the way the trial sweep leaves one. A distributor the test deleted stays
 * deleted (the write needs the document to exist).
 */
export async function leaveTheFinderAsFound(): Promise<void> {
  const ids = [...listedByThisTest];
  listedByThisTest.clear();
  await Promise.all(
    ids.map(async (id) => {
      const url = `${documentUrl(`distributors/${id}`)}?updateMask.fieldPaths=acceptingOrders&currentDocument.exists=true`;
      const response = await adminRequest(url, 'PATCH', {
        fields: encodeFields({ acceptingOrders: false }),
      });
      if (response.ok || response.status === NOT_FOUND) return;
      throw new Error(`Firestore emulator PATCH distributors/${id} → ${response.status}`);
    }),
  );
}

/** Removes a document a test wrote for itself. Nothing happens when it is not there. */
export async function deleteDocument(path: string): Promise<void> {
  const response = await adminRequest(documentUrl(path), 'DELETE');
  await mustSucceed(response, `Firestore emulator DELETE ${path}`);
}

/** What the database holds at `path` right now, or null when there is no such document. */
export async function readDocument(path: string): Promise<Record<string, unknown> | null> {
  const response = await adminRequest(documentUrl(path), 'GET');
  if (response.status === NOT_FOUND) return null;
  const { fields = {} } = (await mustSucceed(response, `Firestore emulator GET ${path}`)) as {
    fields?: Record<string, FirestoreValue>;
  };
  return decodeFields(fields);
}

/**
 * The id of the first document of `collectionPath` (under a document, like `distributors/d/orderContacts`)
 * whose `field` holds exactly `value`, or null: how a flow finds the order it just made on screen.
 */
export async function findDocumentId(
  collectionPath: string,
  field: string,
  value: string,
): Promise<string | null> {
  const slash = collectionPath.lastIndexOf('/');
  const url = `${documentUrl(collectionPath.slice(0, slash))}:runQuery`;
  const response = await adminRequest(url, 'POST', {
    structuredQuery: {
      from: [{ collectionId: collectionPath.slice(slash + 1) }],
      where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: encode(value) } },
      limit: 1,
    },
  });
  const rows = (await mustSucceed(response, `Firestore emulator query ${collectionPath}`)) as {
    document?: { name: string };
  }[];
  return rows[0]?.document?.name.split('/').pop() ?? null;
}

/** How many documents `collectionPath` holds (a test's own subcollection, so it stays small). */
export async function countDocuments(collectionPath: string): Promise<number> {
  const slash = collectionPath.lastIndexOf('/');
  const url = `${documentUrl(collectionPath.slice(0, slash))}:runQuery`;
  const response = await adminRequest(url, 'POST', {
    structuredQuery: { from: [{ collectionId: collectionPath.slice(slash + 1) }], limit: 500 },
  });
  const rows = (await mustSucceed(response, `Firestore emulator query ${collectionPath}`)) as {
    document?: unknown;
  }[];
  return rows.filter((row) => row.document !== undefined).length;
}

// ----------------------------------------------------------------------------------- Auth ---

export interface AuthAccount {
  localId: string;
  email: string;
  emailVerified: boolean;
}

/** The Auth account that uses `email`, or null when nobody does. */
export async function findAuthAccount(email: string): Promise<AuthAccount | null> {
  const path = `/identitytoolkit.googleapis.com/v1/projects/${EMULATOR_PROJECT_ID}/accounts:lookup`;
  const response = await adminRequest(authUrl(path), 'POST', { email: [email] });
  const { users = [] } = (await mustSucceed(response, 'Auth emulator accounts:lookup')) as {
    users?: AuthAccount[];
  };
  return users[0] ?? null;
}

/**
 * What the profile of a new account looks like:
 * - `current`: accepted the terms and the privacy policy in force (a normal account);
 * - `none`: no profile at all (a first sign-in);
 * - `outdated`: accepted versions that are no longer in force;
 * - `privacyMissing`: an account from before the privacy policy was accepted apart.
 */
export type TestProfile = 'current' | 'none' | 'outdated' | 'privacyMissing';

export interface TestAccountOptions {
  /** False pretends a Google account without a confirmed address (it should never happen). */
  emailVerified?: boolean;
  profile?: TestProfile;
}

function profileDocument(account: SeedUser, kind: Exclude<TestProfile, 'none'>) {
  const now = new Date();
  const isCurrent = kind === 'current' || kind === 'privacyMissing';
  const terms = {
    version: isCurrent ? SEED_TERMS_VERSION : OUTDATED_VERSION,
    acceptedAt: now,
  };
  const privacy = {
    version: kind === 'current' ? SEED_PRIVACY_VERSION : OUTDATED_VERSION,
    acceptedAt: now,
  };
  return {
    displayName: account.displayName,
    phone: account.phone,
    ownedDistributorIds: [],
    terms,
    ...(kind === 'privacyMissing' ? {} : { privacy }),
    createdAt: now,
    updatedAt: now,
  };
}

interface Held {
  version: string;
  acceptedAt: Date;
}

/** The profile and, like the app does, one entry of the history for each text it accepted. */
async function writeProfile(account: SeedUser, kind: Exclude<TestProfile, 'none'>): Promise<void> {
  const document = profileDocument(account, kind);
  await writeDocument(`users/${account.uid}`, document);
  const accepted: Record<string, Held | undefined> = {
    terms: document.terms,
    privacy: document.privacy,
  };
  for (const [text, held] of Object.entries(accepted)) {
    if (!held) continue;
    const path = `users/${account.uid}/acceptances/${text}-${held.version}`;
    await writeDocument(path, { document: text, ...held });
  }
}

/**
 * Creates an account only this test uses, so the test can accept with it, found with it or
 * delete it without touching the seeded ones. Like the seeded ones it is linked to a Google id
 * derived from its e-mail (PLAN 2.1): `signInAs(page, account, …)` opens its session. By
 * default it is a customer with a current profile.
 */
export async function createTestAccount(
  tag: string,
  { emailVerified = true, profile = 'current' }: TestAccountOptions = {},
): Promise<SeedUser> {
  const account: SeedUser = {
    uid: `e2e-${tag}`,
    email: `e2e-${tag}@example.com`,
    displayName: `Z. Prueba ${tag}`,
    phone: TEST_PHONE,
    emailVerified,
    hasProfile: profile !== 'none',
  };
  const importPath = `/identitytoolkit.googleapis.com/v1/projects/${EMULATOR_PROJECT_ID}/accounts:batchCreate`;
  const google = {
    providerId: 'google.com',
    rawId: googleIdOf(account.email),
    email: account.email,
    displayName: account.displayName,
  };
  const response = await adminRequest(authUrl(importPath), 'POST', {
    users: [
      {
        localId: account.uid,
        email: account.email,
        displayName: account.displayName,
        emailVerified,
        providerUserInfo: [google],
      },
    ],
  });
  const { error = [] } = (await mustSucceed(response, 'Auth emulator create account')) as {
    error?: unknown[];
  };
  if (error.length > 0) throw new Error(`Auth emulator create account → ${JSON.stringify(error)}`);
  if (profile !== 'none') await writeProfile(account, profile);
  return account;
}
