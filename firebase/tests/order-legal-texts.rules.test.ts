// PLAN §11, 2026-12-14 — an order of the app needs the current terms and privacy policy: the ways
// around it, and what must keep working for an account that fell behind. The plain cases (older or
// missing acceptance) are in orders.rules.test.ts; the acceptance itself, in
// acceptance-history.rules.test.ts.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PRIVACY_VERSION, TERMS_VERSION } from '../../src/domain/legal/versions';
import { MAX_ORDER_LINES } from '../../src/domain/orders/constants';
import {
  acceptOnProfile,
  createEnv,
  createProfile,
  CUSTOMER_UID,
  entriesFor,
  privacyDoc,
  productPath,
  promotionDoc,
  promotionPath,
  seedAcceptedProfile,
  seedDoc,
  seedWorld,
  termsDoc,
  userDoc,
  verified,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId,
  entryPath,
  INSIDE,
  line,
  livePath,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  newRating,
  orderId,
  orderPath,
  PAST,
  phoneOrder,
  type Placing,
  placeOrder,
  ratingPath,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';
import { NOW, rawCommit, type RawWrite } from './raw-commit';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const OLD = '0.1';
const BOTH_OLD = { terms: OLD, privacy: OLD };
const DONE = orderId('done');

const as = (uid: string) => verified(env, uid);
/** `uid` places an app order; by default the first one of CUSTOMER_UID in A. */
const order = (placing: Partial<Placing> = {}, uid: string = CUSTOMER_UID) =>
  placeOrder(as(uid), { order: newOrder(uid), ...placing });
const fallBehind = (uid: string = CUSTOMER_UID) => seedAcceptedProfile(env, uid, BOTH_OLD);
const acceptBoth = { terms: termsDoc(), privacy: privacyDoc() };

/** An older order of the customer in A, named by its live order. */
async function seedPrevious(status: 'pending' | 'delivered') {
  await seedOrder(env, DONE, storedOrder(status));
  await seedDoc(env, livePath(A, CUSTOMER_UID), { orderId: DONE, updatedAt: PAST });
}

beforeAll(async () => {
  env = await createEnv('order-legal-texts');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  for (const d of [A, B]) await seedCatalog(env, d);
});

describe('a profile that only looks like it holds the current texts', () => {
  const at = PAST;
  const terms = { version: TERMS_VERSION, acceptedAt: at };
  const privacy = { version: PRIVACY_VERSION, acceptedAt: at };

  it('control: the same profile, well formed, orders', async () => {
    await seedDoc(env, `users/${CUSTOMER_UID}`, userDoc({ terms, privacy }));
    await assertSucceeds(order());
  });

  it.each([
    ['terms nobody published', { terms: { ...terms, version: '99.0' } }],
    ['the version of the other text', { terms: { ...terms, version: PRIVACY_VERSION } }],
    ['the version with a space', { terms: { ...terms, version: `${TERMS_VERSION} ` } }],
    ['the version as a number', { terms: { ...terms, version: Number(TERMS_VERSION) } }],
    ['the version as a list', { terms: { ...terms, version: [TERMS_VERSION] } }],
    ['the version as null', { terms: { ...terms, version: null } }],
    ['terms without a version', { terms: { acceptedAt: at } }],
    ['terms as text', { terms: TERMS_VERSION }],
    ['terms as a list', { terms: [terms] }],
    ['terms as null', { terms: null }],
    ['a policy nobody published', { privacy: { ...privacy, version: '99.0' } }],
    ['the policy as a number', { privacy: { ...privacy, version: Number(PRIVACY_VERSION) } }],
    ['the policy as text', { privacy: PRIVACY_VERSION }],
    ['the policy as null', { privacy: null }],
  ])('refuses the order with %s', async (_case, change) => {
    await seedDoc(env, `users/${CUSTOMER_UID}`, userDoc({ terms, privacy, ...change }));
    await assertFails(order());
  });
});

describe('an account behind looking for another way in', () => {
  beforeEach(() => fallBehind());

  it('refuses it in another distributor, and over a finished order', async () => {
    await seedPrevious('delivered');
    await assertFails(order());
    await assertFails(order({ d: B }));
  });

  it('refuses the order without its live order, also when one is already there', async () => {
    await assertFails(order({ live: null }));
    await seedPrevious('delivered');
    await assertFails(order({ live: null }));
  });

  it('refuses the order named by the live order of an account that is up to date', async () => {
    await seedAcceptedProfile(env, 'up-to-date', {
      terms: TERMS_VERSION,
      privacy: PRIVACY_VERSION,
    });
    const db = as(CUSTOMER_UID);
    const id = orderId('borrow');
    const entry = entryId('borrow');
    const batch = writeBatch(db);
    batch.set(doc(db, orderPath(A, id)), { ...newOrder(CUSTOMER_UID), lastEntryId: entry });
    batch.set(doc(db, contactPath(A, id)), newContact(CUSTOMER_UID));
    batch.set(doc(db, entryPath(A, id, entry)), logEntry());
    batch.set(doc(db, livePath(A, 'up-to-date')), { orderId: id, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
    await assertFails(order({ order: newOrder('up-to-date', { createdBy: CUSTOMER_UID }) }));
  });

  it('refuses a live order left ready for later', async () => {
    const live = { orderId: orderId('later'), updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(as(CUSTOMER_UID), livePath(A, CUSTOMER_UID)), live));
    await seedPrevious('delivered');
    await assertFails(setDoc(doc(as(CUSTOMER_UID), livePath(A, CUSTOMER_UID)), live));
  });

  it('refuses the order dressed as a phone order', async () => {
    const byPhone = { order: phoneOrder(CUSTOMER_UID), contact: newContact(null) };
    await assertFails(order({ ...byPhone, byRole: 'customer' }));
    await assertFails(order({ ...byPhone, byRole: 'owner' }));
    await assertFails(order({ order: newOrder(CUSTOMER_UID, { origin: 'phone' }) }));
  });

  it.each(['owner-a', 'dispatcher-a', 'driver-a'])(
    'refuses the app order of %s too: a role is not an acceptance',
    async (uid) => {
      await assertSucceeds(order({ id: orderId('before') }, uid));
      await seedOrder(env, orderId('before'), storedOrder('delivered', { customerUid: uid }));
      await fallBehind(uid);
      await assertFails(order({}, uid));
    },
  );
});

// The rule reads the profile as it was before the request: accepting comes first, on its own.
describe('accepting and ordering', () => {
  const RAW = orderId('raw');
  const ENTRY = entryId('raw');
  const rawStamp = { acceptedAt: NOW };

  /** The profile and its two entries; `isNew` writes the whole profile. */
  const rawAcceptance = (uid: string, isNew: boolean): RawWrite[] => [
    {
      path: `users/${uid}`,
      fields: {
        ...(isNew
          ? { displayName: 'C. Persona', phone: null, ownedDistributorIds: [], createdAt: NOW }
          : {}),
        terms: { version: TERMS_VERSION },
        'terms.acceptedAt': NOW,
        privacy: { version: PRIVACY_VERSION },
        'privacy.acceptedAt': NOW,
        updatedAt: NOW,
      },
    },
    {
      path: `users/${uid}/acceptances/terms-${TERMS_VERSION}`,
      fields: { document: 'terms', version: TERMS_VERSION, ...rawStamp },
    },
    {
      path: `users/${uid}/acceptances/privacy-${PRIVACY_VERSION}`,
      fields: { document: 'privacy', version: PRIVACY_VERSION, ...rawStamp },
    },
  ];
  const rawOrder = (uid: string): RawWrite[] => [
    {
      path: orderPath(A, RAW),
      fields: { ...newOrder(uid), lastEntryId: ENTRY, createdAt: NOW, updatedAt: NOW },
    },
    { path: contactPath(A, RAW), fields: { ...newContact(uid), createdAt: NOW } },
    { path: entryPath(A, RAW, ENTRY), fields: logEntry({ at: NOW, byUid: uid }) },
    { path: livePath(A, uid), fields: { orderId: RAW, updatedAt: NOW } },
  ];
  const commit = (uid: string, writes: RawWrite[]) => rawCommit(env.projectId, uid, writes);

  it.each([
    ['an account behind', CUSTOMER_UID, false],
    ['an account without a profile', 'newcomer', true],
  ])('refuses both in one request, in either order: %s', async (_case, uid, isNew) => {
    if (!isNew) await fallBehind(uid);
    const acceptance = rawAcceptance(uid, isNew);
    expect(await commit(uid, [...acceptance, ...rawOrder(uid)])).toBe(403);
    expect(await commit(uid, [...rawOrder(uid), ...acceptance])).toBe(403);
    // Control: the same writes, one request after the other.
    expect(await commit(uid, acceptance)).toBe(200);
    expect(await commit(uid, rawOrder(uid))).toBe(200);
  });

  it('takes the first order of a new account right after its profile', async () => {
    await assertFails(order({}, 'newcomer'));
    await assertSucceeds(createProfile(as('newcomer'), 'newcomer'));
    await assertSucceeds(order({}, 'newcomer'));
  });

  it('asks for both texts: one alone is not enough, and then the order goes', async () => {
    await fallBehind();
    await seedPrevious('delivered');
    await assertFails(acceptOnProfile(as(CUSTOMER_UID), CUSTOMER_UID, { terms: termsDoc() }));
    await seedAcceptedProfile(env, CUSTOMER_UID, { terms: OLD, privacy: PRIVACY_VERSION });
    await assertFails(order());
    await assertSucceeds(acceptOnProfile(as(CUSTOMER_UID), CUSTOMER_UID, { terms: termsDoc() }));
    await assertSucceeds(order());
  });

  it('refuses writing the version in the profile without its entry, so the order stays closed', async () => {
    await fallBehind();
    await assertFails(acceptOnProfile(as(CUSTOMER_UID), CUSTOMER_UID, acceptBoth, {}));
    const undated = { 'terms.version': TERMS_VERSION, 'privacy.version': PRIVACY_VERSION };
    await assertFails(
      acceptOnProfile(as(CUSTOMER_UID), CUSTOMER_UID, undated, entriesFor(acceptBoth)),
    );
    await assertFails(order());
  });

  it('refuses dropping an acceptance in the request of the order', async () => {
    const db = as(CUSTOMER_UID);
    const batch = writeBatch(db);
    const id = orderId('drop');
    const entry = entryId('drop');
    batch.update(doc(db, `users/${CUSTOMER_UID}`), {
      terms: deleteField(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, orderPath(A, id)), { ...newOrder(CUSTOMER_UID), lastEntryId: entry });
    batch.set(doc(db, contactPath(A, id)), newContact(CUSTOMER_UID));
    batch.set(doc(db, entryPath(A, id, entry)), logEntry());
    batch.set(doc(db, livePath(A, CUSTOMER_UID)), { orderId: id, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
  });
});

describe('what an account behind keeps', () => {
  beforeEach(() => fallBehind());

  it('follows and cancels the order it already had', async () => {
    await seedPrevious('pending');
    const db = as(CUSTOMER_UID);
    for (const path of [orderPath(A, DONE), contactPath(A, DONE), livePath(A, CUSTOMER_UID)]) {
      await assertSucceeds(getDoc(doc(db, path)));
    }
    await assertSucceeds(
      moveOrder(db, {
        id: DONE,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'customerRequest' },
        },
        entry: logEntry({ from: 'pending', to: 'cancelled', reason: 'customerRequest' }),
      }),
    );
  });

  it('rates the delivery it already had', async () => {
    await seedPrevious('delivered');
    await assertSucceeds(setDoc(doc(as(CUSTOMER_UID), ratingPath(A, DONE)), newRating()));
  });

  it('works in the office: a phone order is not its own', async () => {
    await fallBehind('dispatcher-a');
    await assertSucceeds(
      order({ order: phoneOrder('dispatcher-a'), byRole: 'dispatcher' }, 'dispatcher-a'),
    );
  });
});

// The request with the most documents read by the rules: six products, three promotions and the
// previous order.
it(`takes the heaviest order over a finished one: ${MAX_ORDER_LINES} lines, 3 promotions`, async () => {
  const products = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];
  const slots = ['o00', 'o01', 'o02'];
  const published = promotionDoc({ startsAt: PAST, createdAt: PAST, updatedAt: PAST });
  for (const [index, slot] of slots.entries()) {
    await seedDoc(env, promotionPath(A, slot), {
      ...published,
      productIds: products.slice(index * 2, index * 2 + 2),
    });
  }
  const price = Number(published.priceCents);
  const lines = products.map((productId, index) =>
    line({
      productId,
      quantity: 1,
      unitPriceCents: price,
      discountCents: 5200 - price,
      promotionId: slots[Math.floor(index / 2)],
      promotionTitle: published.title,
    }),
  );
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await updateDoc(doc(db, `distributors/${A}`), { maxCylindersPerOrder: MAX_ORDER_LINES });
    for (const slot of products) {
      await updateDoc(doc(db, productPath(A, slot)), { promotedUntil: published.endsAt });
    }
  });
  await seedPrevious('delivered');
  const heaviest: Partial<Placing> = {
    order: newOrder(CUSTOMER_UID, { lines }),
    contact: newContact(CUSTOMER_UID, {
      customerName: 'Ñ'.repeat(80),
      address: { point: INSIDE, line: 'Á'.repeat(160), reference: 'É'.repeat(160) },
    }),
    promotions: Object.fromEntries(slots.map((slot) => [slot, { soldUnits: 2 }])),
  };
  await fallBehind();
  await assertFails(order(heaviest));
  await seedAcceptedProfile(env, CUSTOMER_UID, {
    terms: TERMS_VERSION,
    privacy: PRIVACY_VERSION,
  });
  await assertSucceeds(order(heaviest));
});
