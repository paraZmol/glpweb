import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayUnion,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import {
  ACCEPTED_TEXTS,
  type AcceptedText,
  acceptanceEntryId,
  PRIVACY_VERSION,
  TERMS_VERSION,
} from '../../src/domain/legal/versions';
import { DEFAULT_SCHEDULE, TRIAL_DAYS } from '../../src/domain/tenancy/constants';
import type { DistributorStatus, MemberRole } from '../../src/domain/tenancy/types';

export type Db = ReturnType<RulesTestContext['firestore']>;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// The mutation run (scripts/mutate-rules.mjs) points these at a deliberately broken copy of the
// rules and at emulator projects of its own, so several copies can be tested side by side.
const RULES_FILE = process.env.RULES_FILE ?? 'firebase/firestore.rules';
const PROJECT_PREFIX = process.env.RULES_PROJECT_PREFIX ?? 'demo-glpweb';

/** Each test file gets its own emulator project so files never see each other's data. */
export function createEnv(suffix: string): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: `${PROJECT_PREFIX}-${suffix}`,
    firestore: {
      rules: readFileSync(RULES_FILE, 'utf8'),
      host: EMULATOR_HOST,
      port: emulatorPorts().firestore,
    },
  });
}

export const emailOf = (uid: string) => `${uid}@example.com`;

/**
 * What Firebase Auth puts in the token about how the session started. Typed loosely on
 * purpose: the attacks name providers the library does not list.
 */
const signedInWith = (provider: string) =>
  ({ firebase: { sign_in_provider: provider, identities: {} } }) as never;

/** A session as the app starts them: through Google, which hands over a confirmed e-mail. */
export function verified(env: RulesTestEnvironment, uid: string): Db {
  return env
    .authenticatedContext(uid, {
      email: emailOf(uid),
      email_verified: true,
      ...(signedInWith('google.com') as object),
    })
    .firestore();
}

/**
 * A session with a verified e-mail that did NOT come in through Google (PLAN 2.1): the app
 * offers no such way in, so only a hostile or a left-over client holds one.
 */
export function verifiedThrough(env: RulesTestEnvironment, uid: string, provider: string): Db {
  return env
    .authenticatedContext(uid, {
      email: emailOf(uid),
      email_verified: true,
      ...(signedInWith(provider) as object),
    })
    .firestore();
}

/**
 * A Google session whose e-mail is not verified. Google always confirms it, so this is the
 * session that should not exist; it differs from `verified` in that one claim only, so a
 * refusal can only come from the e-mail check.
 */
export function unverified(env: RulesTestEnvironment, uid: string): Db {
  return env
    .authenticatedContext(uid, {
      email: emailOf(uid),
      email_verified: false,
      ...(signedInWith('google.com') as object),
    })
    .firestore();
}

/** An anonymous Firebase session on that uid: no e-mail at all. The app never starts one. */
export function signedInAnonymously(env: RulesTestEnvironment, uid: string): Db {
  return env.authenticatedContext(uid, signedInWith('anonymous')).firestore();
}

export function anonymous(env: RulesTestEnvironment): Db {
  return env.unauthenticatedContext().firestore();
}

export const daysFromNow = (days: number) => Timestamp.fromMillis(Date.now() + days * MS_PER_DAY);

// ---------------------------------------------------------------------------------------------
// Valid documents, as a well-behaved client writes them. Tests change one thing at a time.
// ---------------------------------------------------------------------------------------------

/** A copy of `data` without one field, to attack "required" checks. */
export function without(data: Record<string, unknown>, field: string): Record<string, unknown> {
  const { [field]: _dropped, ...rest } = data;
  return rest;
}

export function termsDoc(change: Record<string, unknown> = {}) {
  return { version: TERMS_VERSION, acceptedAt: serverTimestamp(), ...change };
}

export function privacyDoc(change: Record<string, unknown> = {}) {
  return { version: PRIVACY_VERSION, acceptedAt: serverTimestamp(), ...change };
}

export function userDoc(change: Record<string, unknown> = {}) {
  return {
    displayName: 'C. Persona',
    phone: null,
    ownedDistributorIds: [],
    terms: termsDoc(),
    privacy: privacyDoc(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

// ---------------------------------------------------------------------------------------------
// Acceptances: the field of the profile and its line in the history travel in one batch.
// ---------------------------------------------------------------------------------------------

export const CURRENT_VERSION_OF: Record<AcceptedText, string> = {
  terms: TERMS_VERSION,
  privacy: PRIVACY_VERSION,
};

/** History entries by document id, as `createProfile` and `acceptOnProfile` send them. */
export type Entries = Record<string, Record<string, unknown>>;

/** One line of the history of acceptances, as a well-behaved client writes it. */
export function entryDoc(text: AcceptedText, change: Record<string, unknown> = {}) {
  return {
    document: text,
    version: CURRENT_VERSION_OF[text],
    acceptedAt: serverTimestamp(),
    ...change,
  };
}

export const entryPath = (uid: string, text: AcceptedText, version = CURRENT_VERSION_OF[text]) =>
  `users/${uid}/acceptances/${acceptanceEntryId(text, version)}`;

/** The well-formed entry of the current version of `text`, under its id. */
export function currentEntry(text: AcceptedText, change: Record<string, unknown> = {}): Entries {
  return { [acceptanceEntryId(text, CURRENT_VERSION_OF[text])]: entryDoc(text, change) };
}

function versionIn(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('version' in value)) return null;
  return typeof value.version === 'string' ? value.version : null;
}

/**
 * The entries that go with the acceptances `data` carries: one per text whose value names a
 * version, with that version and stamped now. An attack on the profile then fails for what it
 * changed, not for a missing entry.
 */
export function entriesFor(data: Record<string, unknown>): Entries {
  const entries: Entries = {};
  for (const text of ACCEPTED_TEXTS) {
    const version = versionIn(data[text]);
    if (version !== null) entries[acceptanceEntryId(text, version)] = entryDoc(text, { version });
  }
  return entries;
}

function setEntries(batch: ReturnType<typeof writeBatch>, db: Db, uid: string, entries: Entries) {
  for (const [id, entry] of Object.entries(entries)) {
    batch.set(doc(db, `users/${uid}/acceptances/${id}`), entry);
  }
}

/** Creates a profile the way the app does: with the history entries of what it accepts. */
export function createProfile(
  db: Db,
  uid: string,
  profile: Record<string, unknown> = userDoc(),
  entries: Entries = entriesFor(profile),
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, `users/${uid}`), profile);
  setEntries(batch, db, uid, entries);
  return batch.commit();
}

/** Updates a profile, stamped now, together with the history entries of what it accepts. */
export function acceptOnProfile(
  db: Db,
  uid: string,
  change: Record<string, unknown>,
  entries: Entries = entriesFor(change),
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, `users/${uid}`), { ...change, updatedAt: serverTimestamp() });
  setEntries(batch, db, uid, entries);
  return batch.commit();
}

export function addressDoc(change: Record<string, unknown> = {}) {
  return {
    label: 'Casa',
    addressLine: 'Calle Uno 123',
    reference: '',
    location: { lat: -12.0464, lng: -77.0428 },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

export const DISTRIBUTOR_NAME = 'Gas Demo';

const DISTRIBUTOR_ID_LENGTH = 20;

/**
 * An id with the shape of the ones Firestore generates (20 letters and digits), readable in a
 * failure message: `newDistributorId('New')` is `distNew0000000000000`.
 */
export function newDistributorId(label: string): string {
  return `dist${label}`.padEnd(DISTRIBUTOR_ID_LENGTH, '0');
}

/** The public document as the founding batch writes it: unlisted until it is approved. */
export function distributorDoc(slug: string, change: Record<string, unknown> = {}) {
  return {
    name: DISTRIBUTOR_NAME,
    slug,
    contactPhone: '900000001',
    whatsapp: '900000001',
    addressLine: 'Av. Principal 100',
    plant: { lat: -12.0464, lng: -77.0428 },
    coverageRadiusKm: 5,
    brandColor: '#d9480f',
    acceptingOrders: false,
    schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] },
    maxCylindersPerOrder: 3,
    brands: [],
    priceFromCents: null,
    currency: 'PEN',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

/**
 * The control document as the founding batch writes it: plan state, founder, a listing that
 * waits for its review and the copy of the public name. The copy of the link depends on the
 * distributor: pass `{ slug }` (`foundDistributor` adds it by itself).
 */
export function controlDoc(ownerUid: string, change: Record<string, unknown> = {}) {
  return {
    ownerUid,
    status: 'trial',
    trialEndsAt: daysFromNow(TRIAL_DAYS),
    listingApproved: false,
    distributorName: DISTRIBUTOR_NAME,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

export function slugDoc(distributorId: string, change: Record<string, unknown> = {}) {
  return { distributorId, createdAt: serverTimestamp(), ...change };
}

/** The name every member of the seeded world carries (`memberDoc`). */
export const MEMBER_NAME = 'A. Persona';

export function memberDoc(
  distributorId: string,
  uid: string,
  role: MemberRole,
  change: Record<string, unknown> = {},
) {
  return {
    uid,
    distributorId,
    role,
    active: true,
    displayName: MEMBER_NAME,
    distributorName: DISTRIBUTOR_NAME,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

/** A product of the catalogue (PLAN 3.1) as the owner's client writes it: on sale, both ways. */
export function productDoc(change: Record<string, unknown> = {}) {
  return {
    brand: 'Marca Uno',
    brandColor: '#1757d6',
    weightKg: 10,
    name: 'Balón 10 kg',
    refillPriceCents: 5200,
    fullPriceCents: 18500,
    currency: 'PEN',
    active: true,
    sortOrder: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

export const productPath = (d: string, slot: string) => `distributors/${d}/products/${slot}`;

/**
 * A promotion (PLAN 3.5) as the owner's client writes it: P1, "Precio especial" on the refill of
 * p00 at S/ 48.00, starting now and ending in a week, 2 per order, published, by `owner-a`.
 * `change` may name the parameters of another kind; pass `undefined` to drop a field.
 */
export function promotionDoc(change: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = {
    title: 'Precio especial',
    type: 'fixedPrice',
    priceSource: 'own',
    priceCents: 4800,
    productIds: ['p00'],
    saleMode: 'refill',
    startsAt: serverTimestamp(),
    endsAt: daysFromNow(7),
    active: true,
    maxUnitsPerOrder: 2,
    totalUnits: null,
    soldUnits: 0,
    conditions: '',
    createdBy: 'owner-a',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    switchedOffBy: null,
    switchedOffAt: null,
    ...change,
  };
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}

export const promotionPath = (d: string, slot: string) => `distributors/${d}/promotions/${slot}`;

/** The name every profile of the seeded world carries (`userDoc`). */
export const PROFILE_NAME = 'C. Persona';

/** Invitation codes with the shape of an automatic id (20 letters and digits). */
export const INVITE_CODE = 'Invite0000000000000A';
export const OTHER_INVITE_CODE = 'Invite0000000000000B';

export const invitePath = (d: string, code: string) => `distributors/${d}/invites/${code}`;

/** An invitation as an owner's client creates it (PLAN 3.2): a driver, tied to nobody. */
export function inviteDoc(change: Record<string, unknown> = {}) {
  return {
    role: 'driver',
    email: null,
    distributorName: DISTRIBUTOR_NAME,
    status: 'pending',
    createdBy: 'owner-a',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

/**
 * A pending invitation written with the rules disabled, created `ageMs` ago (now by default)
 * by the owner of A.
 */
export function seedInvite(
  env: RulesTestEnvironment,
  d: string,
  code: string,
  change: Record<string, unknown> = {},
  ageMs = 0,
): Promise<void> {
  const at = Timestamp.fromMillis(Date.now() - ageMs);
  return seedDoc(env, invitePath(d, code), inviteDoc({ createdAt: at, updatedAt: at, ...change }));
}

export interface JoinOptions {
  d: string;
  code: string;
  uid: string;
  /** Role of the member it creates; the invitation's role, `driver`, by default. */
  role?: MemberRole;
  /** Replaces, or adds to, the member document; `null` leaves it out of the batch. */
  member?: Record<string, unknown> | null;
  /** Replaces, or adds to, what the invitation receives; `null` leaves it out of the batch. */
  invite?: Record<string, unknown> | null;
}

/**
 * What the app sends to use an invitation (PLAN 3.2): the account creates its own member with
 * the role of the invitation and the name of its profile, and marks the invitation used by
 * itself, in one batch.
 */
export function joinWith(db: Db, options: JoinOptions): Promise<void> {
  const { d, code, uid } = options;
  const batch = writeBatch(db);
  if (options.member !== null) {
    batch.set(doc(db, `distributors/${d}/members/${uid}`), {
      ...memberDoc(d, uid, options.role ?? 'driver', {
        displayName: PROFILE_NAME,
        inviteId: code,
      }),
      ...options.member,
    });
  }
  if (options.invite !== null) {
    batch.update(doc(db, invitePath(d, code)), {
      status: 'accepted',
      acceptedBy: uid,
      acceptedAt: serverTimestamp(),
      // Using it clears the address it was tied to (PLAN §11, 2026-10-16).
      email: null,
      updatedAt: serverTimestamp(),
      ...options.invite,
    });
  }
  return batch.commit();
}

/** What an owner sends to withdraw an invitation. */
export function revokeInvite(db: Db, d: string, code: string, uid: string): Promise<void> {
  return updateDoc(doc(db, invitePath(d, code)), {
    status: 'revoked',
    revokedBy: uid,
    revokedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export const helperPath = (d: string, slot: string) => `distributors/${d}/helpers/${slot}`;

/** A helper (PLAN 3.2) as the owner's client writes it. */
export function helperDoc(change: Record<string, unknown> = {}) {
  return {
    name: 'P. Ayudante',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

export const vehiclePath = (d: string, slot: string) => `distributors/${d}/vehicles/${slot}`;

/** A vehicle (PLAN 3.3) as the client of the owner or the dispatcher writes it. */
export function vehicleDoc(change: Record<string, unknown> = {}) {
  return {
    kind: 'motorcycle',
    name: 'Moto roja',
    plate: 'ABC-123',
    capacityCylinders: 3,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

export const plantStockPath = (d: string, productId: string) =>
  `distributors/${d}/plantStock/${productId}`;
export const movementPath = (d: string, id: string) => `distributors/${d}/stockMovements/${id}`;

/** Movement ids with the shape of an automatic id (20 letters and digits). */
export const MOVEMENT_ID = 'Movement00000000000A';
export const OTHER_MOVEMENT_ID = 'Movement00000000000B';

/** A stock document as the seed or an earlier movement left it. */
export function plantStockDoc(change: Record<string, unknown> = {}) {
  return {
    full: 40,
    empty: 12,
    lastMovementId: 'Movement000000000000',
    updatedAt: Timestamp.fromDate(new Date('2026-02-01T12:00:00Z')),
    ...change,
  };
}

/** What one adjustment writes: the counts it moves and the movement that tells it. */
export interface AdjustmentWrite {
  d?: string;
  productId?: string;
  movementId?: string;
  /** What the stock held before: zero for a product never moved. */
  before?: { full: number; empty: number };
  fullDelta?: number;
  emptyDelta?: number;
  /** Fields of the movement to change or add, after the consistent ones. */
  movement?: Record<string, unknown>;
  /** Fields of the stock to change or add, after the consistent ones. */
  stock?: Record<string, unknown>;
  /** Write only the stock, only the movement, or both (default). */
  only?: 'stock' | 'movement';
  authorUid?: string;
  authorName?: string;
  /** A batch that already holds other writes of the attack. */
  batch?: ReturnType<typeof writeBatch>;
}

/**
 * The batch of a manual adjustment of the plant stock (PLAN 3.4) as the app writes it, with the
 * author `owner-a` and the name every seeded member carries; each part can be bent for attacks.
 */
export function adjustStock(db: Db, write: AdjustmentWrite = {}): Promise<void> {
  const d = write.d ?? WORLD.a.d;
  const productId = write.productId ?? 'p00';
  const movementId = write.movementId ?? MOVEMENT_ID;
  const before = write.before ?? { full: 40, empty: 12 };
  const fullDelta = write.fullDelta ?? 20;
  const emptyDelta = write.emptyDelta ?? -12;
  const after = { full: before.full + fullDelta, empty: before.empty + emptyDelta };
  const batch = write.batch ?? writeBatch(db);
  if (write.only !== 'movement') {
    batch.set(doc(db, plantStockPath(d, productId)), {
      ...after,
      lastMovementId: movementId,
      updatedAt: serverTimestamp(),
      ...write.stock,
    });
  }
  if (write.only !== 'stock') {
    batch.set(doc(db, movementPath(d, movementId)), {
      kind: 'adjustment',
      productId,
      reason: 'supplier',
      note: null,
      fullDelta,
      emptyDelta,
      fullAfter: after.full,
      emptyAfter: after.empty,
      authorUid: write.authorUid ?? 'owner-a',
      authorName: write.authorName ?? MEMBER_NAME,
      createdAt: serverTimestamp(),
      ...write.movement,
    });
  }
  return batch.commit();
}

export function privateDoc(ownerUid: string, change: Record<string, unknown> = {}) {
  return {
    ownerUid,
    ownerName: 'A. Persona',
    ownerPhone: '900000002',
    ownerEmail: emailOf(ownerUid),
    plan: 'trial',
    taxId: '20000000001',
    legalName: 'Gas Demo S.A.C.',
    hydrocarbonsRegistry: '00000-074-000000',
    terms: termsDoc(),
    authorityDeclaredAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...change,
  };
}

// ---------------------------------------------------------------------------------------------
// The founding batch (PLAN 2.2): distributor + control + slug + owner member + private settings
// + the founder's own list of distributors. Every piece can be replaced or dropped to attack it.
// ---------------------------------------------------------------------------------------------

type Piece = Record<string, unknown> | null;

export interface FoundingOptions {
  d: string;
  uid: string;
  slug: string;
  /** Document id of the slug, when the attack wants it to differ from the distributor's slug. */
  slugId?: string;
  distributor?: Piece;
  control?: Piece;
  slugData?: Piece;
  member?: Piece;
  settings?: Piece;
  /** A control document without `slug` gets the one of the distributor; `false` leaves it out. */
  copiesSlug?: boolean;
  /** `false` leaves the founder's profile untouched. */
  userUpdate?: Record<string, unknown> | false;
}

function foundingControl({ uid, slug, control, copiesSlug }: FoundingOptions): Piece {
  if (control === null) return null;
  const written = control ?? controlDoc(uid);
  return copiesSlug === false ? written : { slug, ...written };
}

export function foundDistributor(db: Db, options: FoundingOptions): Promise<void> {
  const { d, uid, slug } = options;
  const pieces: [string, Piece][] = [
    [
      `distributors/${d}`,
      options.distributor === undefined ? distributorDoc(slug) : options.distributor,
    ],
    [`distributors/${d}/private/control`, foundingControl(options)],
    [
      `slugs/${options.slugId ?? slug}`,
      options.slugData === undefined ? slugDoc(d) : options.slugData,
    ],
    [
      `distributors/${d}/members/${uid}`,
      options.member === undefined ? memberDoc(d, uid, 'owner') : options.member,
    ],
    [
      `distributors/${d}/private/settings`,
      options.settings === undefined ? privateDoc(uid) : options.settings,
    ],
  ];
  const batch = writeBatch(db);
  for (const [path, data] of pieces) if (data !== null) batch.set(doc(db, path), data);
  if (options.userUpdate !== false) {
    batch.update(
      doc(db, `users/${uid}`),
      options.userUpdate ?? { ownedDistributorIds: arrayUnion(d), updatedAt: serverTimestamp() },
    );
  }
  return batch.commit();
}

/** What a control document carries when its listing goes back to review. */
export function backToReview(): Record<string, unknown> {
  return {
    listingApproved: false,
    approvedAt: deleteField(),
    approvedBy: deleteField(),
    reviewedProfileAt: deleteField(),
    reviewedSettingsAt: deleteField(),
    updatedAt: serverTimestamp(),
  };
}

/**
 * What an approval says it reviewed (PLAN 2.11): the `updatedAt` of the public profile and of
 * the private settings as they are stored right now, read with the rules disabled. It is what a
 * platform admin has on screen when nobody edited the listing since it opened the review.
 */
export async function reviewedMarks(
  env: RulesTestEnvironment,
  d: string,
): Promise<{ reviewedProfileAt: unknown; reviewedSettingsAt: unknown }> {
  let marks = { reviewedProfileAt: null as unknown, reviewedSettingsAt: null as unknown };
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const profile = await getDoc(doc(db, `distributors/${d}`));
    const settings = await getDoc(doc(db, `distributors/${d}/private/settings`));
    marks = {
      reviewedProfileAt: profile.get('updatedAt') ?? null,
      reviewedSettingsAt: settings.get('updatedAt') ?? null,
    };
  });
  return marks;
}

export const reviewPath = (d: string) => `distributors/${d}/private/review`;

/**
 * What a platform admin writes to leave a note for the owner (PLAN 3.2): the mark in the control
 * document — which also clears the mark of a correction, as a new note is a new question — and
 * the text in private/review, stamped with the same server time. `control` adds to, or replaces,
 * what the control document receives.
 */
export function noteWrites(note: unknown, control: Record<string, unknown> = {}) {
  return {
    control: {
      reviewNoteAt: serverTimestamp(),
      correctedAt: deleteField(),
      updatedAt: serverTimestamp(),
      ...control,
    },
    review: { note, writtenAt: serverTimestamp() },
  };
}

/** Leaves a note as `db` (a platform admin, when it is meant to pass), in one batch. */
export function leaveNote(
  db: Db,
  d: string,
  note: unknown,
  control: Record<string, unknown> = {},
): Promise<void> {
  const writes = noteWrites(note, control);
  const batch = writeBatch(db);
  batch.update(doc(db, `distributors/${d}/private/control`), writes.control);
  batch.set(doc(db, reviewPath(d)), writes.review);
  return batch.commit();
}

/**
 * What a well-behaved client sends when an owner changes the name or a phone (PLAN 2.11): the
 * edit, which also unlists the distributor, and the listing back to review — with the copy of a
 * new name — in one batch. `control` adds to, or replaces, what the control document receives.
 */
export function editIdentity(
  db: Db,
  d: string,
  change: Record<string, unknown>,
  control: Record<string, unknown> = {},
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, `distributors/${d}`), {
    ...change,
    acceptingOrders: false,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, `distributors/${d}/private/control`), {
    ...backToReview(),
    ...('name' in change ? { distributorName: change.name } : {}),
    ...control,
  });
  return batch.commit();
}

// ---------------------------------------------------------------------------------------------
// Seeded world, written with the rules disabled.
// ---------------------------------------------------------------------------------------------

export interface SeededDistributor {
  d: string;
  slug: string;
  status: DistributorStatus;
  trialEndsAt: Timestamp;
  /** False for a listing that still waits for its review; approved when left out. */
  listingApproved?: boolean;
  /** uid → role. The first owner listed is the founder. */
  members: Record<string, MemberRole>;
}

const PAST = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));

/**
 * A and B are healthy and so is `trial`; `pending` may operate but waits for its review, so it
 * is not listed; the others are approved and read-only for a different reason each.
 * `customer` has a profile and no membership; `admin` is a platform admin.
 */
export const WORLD = {
  a: {
    d: 'dist-a',
    slug: 'gas-demo-a',
    status: 'active',
    trialEndsAt: PAST,
    members: { 'owner-a': 'owner', 'dispatcher-a': 'dispatcher', 'driver-a': 'driver' },
  },
  b: {
    d: 'dist-b',
    slug: 'gas-demo-b',
    status: 'active',
    trialEndsAt: PAST,
    members: { 'owner-b': 'owner', 'dispatcher-b': 'dispatcher', 'driver-b': 'driver' },
  },
  trial: {
    d: 'dist-trial',
    slug: 'gas-demo-trial',
    status: 'trial',
    trialEndsAt: daysFromNow(10),
    members: { 'owner-trial': 'owner' },
  },
  suspended: {
    d: 'dist-suspended',
    slug: 'gas-demo-suspended',
    status: 'suspended',
    trialEndsAt: daysFromNow(10),
    members: { 'owner-suspended': 'owner', 'driver-suspended': 'driver' },
  },
  expired: {
    d: 'dist-expired',
    slug: 'gas-demo-expired',
    status: 'trial',
    trialEndsAt: PAST,
    members: { 'owner-expired': 'owner', 'driver-expired': 'driver' },
  },
  pastDue: {
    d: 'dist-past-due',
    slug: 'gas-demo-past-due',
    status: 'pastDue',
    trialEndsAt: PAST,
    members: { 'owner-past-due': 'owner' },
  },
  pending: {
    d: 'dist-pending',
    slug: 'gas-demo-pending',
    status: 'trial',
    trialEndsAt: daysFromNow(20),
    listingApproved: false,
    members: { 'owner-pending': 'owner', 'driver-pending': 'driver' },
  },
} satisfies Record<string, SeededDistributor>;

export const ADMIN_UID = 'admin';
/** The launch switch of ordering from the app (PLAN §11, 2026-12-05). */
export const LAUNCH_PATH = 'platform/launch';
export const CUSTOMER_UID = 'customer';

const founderOf = (seeded: SeededDistributor) => Object.keys(seeded.members)[0] ?? '';

const isApproved = (seeded: SeededDistributor) => seeded.listingApproved !== false;

/** Same condition as the domain `isOpenToPublic`, at the moment of seeding. */
const takesOrders = (seeded: SeededDistributor) =>
  isApproved(seeded) &&
  (seeded.status === 'active' ||
    (seeded.status === 'trial' && seeded.trialEndsAt.toMillis() > Date.now()));

/** The control document of a seeded distributor: approved by the admin unless it says otherwise. */
export function seededControlDoc(
  ownerUid: string,
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  const at = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
  return controlDoc(ownerUid, {
    listingApproved: true,
    approvedAt: at,
    approvedBy: ADMIN_UID,
    createdAt: at,
    updatedAt: at,
    ...change,
  });
}

/**
 * The Yape/Plin number of every seeded distributor: a delivery paid with Yape or Plin needs one
 * (PLAN §11, 2026-12-16). Remove it with `seedDoc`/`update` to test a distributor without it.
 */
export const SEEDED_YAPE_PLIN_PHONE = '900000009';

export async function seedWorld(env: RulesTestEnvironment): Promise<void> {
  const at = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
  const stamps = { createdAt: at, updatedAt: at };
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const seeded of Object.values(WORLD)) {
      const founder = founderOf(seeded);
      const { d, slug, status, trialEndsAt } = seeded;
      batch.set(
        doc(db, `distributors/${d}`),
        distributorDoc(slug, {
          acceptingOrders: takesOrders(seeded),
          yapePlinPhone: SEEDED_YAPE_PLIN_PHONE,
          ...stamps,
        }),
      );
      batch.set(
        doc(db, `distributors/${d}/private/control`),
        isApproved(seeded)
          ? seededControlDoc(founder, { status, trialEndsAt, slug })
          : controlDoc(founder, { status, trialEndsAt, slug, ...stamps }),
      );
      batch.set(doc(db, `slugs/${slug}`), { distributorId: d, createdAt: at });
      batch.set(doc(db, `distributors/${d}/private/settings`), privateDoc(founder, stamps));
      for (const [uid, role] of Object.entries(seeded.members)) {
        batch.set(doc(db, `distributors/${d}/members/${uid}`), memberDoc(d, uid, role, stamps));
        const owned = uid === founder ? [d] : [];
        batch.set(doc(db, `users/${uid}`), userDoc({ ownedDistributorIds: owned, ...stamps }));
      }
    }
    batch.set(doc(db, `users/${CUSTOMER_UID}`), userDoc(stamps));
    batch.set(doc(db, `users/${ADMIN_UID}`), userDoc(stamps));
    batch.set(doc(db, `platformAdmins/${ADMIN_UID}`), { createdAt: at });
    // Orders open, as after the launch: order-launch.rules.test.ts closes them.
    batch.set(doc(db, LAUNCH_PATH), { ordersOpen: true, updatedAt: at });
    await batch.commit();
  });
}

/** Writes one document with the rules disabled. */
export async function seedDoc(
  env: RulesTestEnvironment,
  path: string,
  data: Record<string, unknown>,
): Promise<void> {
  await env.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), path), data));
}

/**
 * A profile that accepted `versions` on `at`, with its history, written with the rules
 * disabled. A text left out was never accepted: the profile has no such field.
 */
export async function seedAcceptedProfile(
  env: RulesTestEnvironment,
  uid: string,
  versions: Partial<Record<AcceptedText, string>>,
  at: Timestamp = PAST,
): Promise<void> {
  const held = Object.fromEntries(
    Object.entries(versions).map(([text, version]) => [text, { version, acceptedAt: at }]),
  );
  const { terms: _terms, privacy: _privacy, ...rest } = userDoc({ createdAt: at, updatedAt: at });
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `users/${uid}`), { ...rest, ...held });
    for (const [text, version] of Object.entries(versions)) {
      const entry = { document: text, version, acceptedAt: at };
      batch.set(doc(db, `users/${uid}/acceptances/${text}-${version}`), entry);
    }
    await batch.commit();
  });
}

/** A profile for a fresh account, so it can found distributors. */
export function seedProfile(env: RulesTestEnvironment, uid: string): Promise<void> {
  const at = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
  return seedDoc(env, `users/${uid}`, userDoc({ createdAt: at, updatedAt: at }));
}

// ------------------------------------------------------------------------------ tracking key ----

let renewals = 0;

/** A key of the positions never used before in this run (PLAN 6.1): 20 letters and digits. */
export const freshTrackingKey = () => `Renew${String((renewals += 1)).padStart(15, '0')}`;

export const trackingKeyPath = (d: string) => `distributors/${d}/trackingKeys/current`;

/**
 * Switches a member off as the app does (PLAN 6.1, §11 2026-12-16): the same request renews the
 * key of the live positions (the rules demand it). `actor` is the uid behind `db`.
 */
export function switchOff(
  db: Db,
  actor: string,
  memberPath: string,
  change: Record<string, unknown> = {},
): Promise<void> {
  const d = memberPath.split('/')[1] ?? '';
  const batch = writeBatch(db);
  batch.update(doc(db, memberPath), { active: false, updatedAt: serverTimestamp(), ...change });
  batch.set(doc(db, trackingKeyPath(d)), {
    key: freshTrackingKey(),
    rotatedAt: serverTimestamp(),
    rotatedBy: actor,
  });
  return batch.commit();
}

/**
 * A change of a member as the app writes it: switching off goes with its renewed key
 * (`switchOff`), anything else is a plain update. So a refusal of a switch-off can only come
 * from who may switch whom off, never from the missing key.
 */
export function changeMember(
  db: Db,
  actor: string,
  memberPath: string,
  change: Record<string, unknown>,
): Promise<void> {
  const { active, ...rest } = change;
  if (active === false) return switchOff(db, actor, memberPath, rest);
  return updateDoc(doc(db, memberPath), { ...change, updatedAt: serverTimestamp() });
}
