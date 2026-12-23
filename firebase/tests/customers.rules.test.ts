// PLAN 4.9 (user 2026-12-21): the distributor's book of customers. The owner and the dispatcher
// keep it; a driver only reads the card of the phone of the order it carries and, at that door,
// saves the point. Nobody else reads or writes it, another distributor least of all.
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
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  CUSTOMER_ADDRESS_MAX_LENGTH,
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  CUSTOMERS_QUERY_LIMIT,
} from '../../src/domain/customers/customer-book';
import {
  CARD_PHONE,
  customerPath,
  DOOR,
  doorCard,
  officeCard,
  OTHER_PHONE,
  seedCard,
  seedCarried,
  storedCard,
} from './customer-helpers';
import {
  ADMIN_UID,
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedDoc,
  seedWorld,
  verified,
  without,
  WORLD,
} from './helpers';
import {
  INACTIVE_DRIVER,
  newContact,
  orderId,
  OTHER_DRIVER,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedShiftOf,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SUSPENDED = WORLD.suspended.d;
const CARRIED = orderId('card');
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
const MOVED = { lat: -12.06, lng: -77.05 };

const as = (uid: string) => verified(env, uid);
const cardOf = (db: Db, d = A, phone = CARD_PHONE) => doc(db, customerPath(d, phone));
const save = (db: Db, data: Record<string, unknown>, d = A, phone = CARD_PHONE) =>
  setDoc(cardOf(db, d, phone), data);
const listCards = (db: Db, d = A, cap: number | null = CUSTOMERS_QUERY_LIMIT) => {
  const cards = collection(db, `distributors/${d}/customers`);
  return getDocs(
    cap === null
      ? query(cards, orderBy('updatedAt'))
      : query(cards, orderBy('updatedAt'), limit(cap)),
  );
};
/** The point a driver saves at the door, as the repository writes it on a stored card. */
const doorPoint = (by: string, change: Record<string, unknown> = {}) => ({
  point: DOOR,
  pointBy: by,
  pointAt: serverTimestamp(),
  ...change,
});
const savePoint = (db: Db, by: string, change: Record<string, unknown> = {}, d = A) =>
  updateDoc(cardOf(db, d), doorPoint(by, change));
/** An edit of the office on a stored card that leaves its point alone. */
const officeEdit = (by: string, change: Record<string, unknown> = {}) => ({
  name: 'C. Persona Dos',
  updatedBy: by,
  updatedAt: serverTimestamp(),
  ...change,
});

beforeAll(async () => {
  env = await createEnv('customers');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedDrivers(env);
});

describe('the office keeps the book', () => {
  it.each(['owner-a', 'dispatcher-a'])('lets %s save a new card', async (uid) => {
    await assertSucceeds(save(as(uid), officeCard(uid)));
  });

  it('lets the office save a card without point, address or reference', async () => {
    const bare = { point: null, pointBy: null, pointAt: null, addressLine: null, reference: null };
    await assertSucceeds(save(as('owner-a'), officeCard('owner-a', bare)));
  });

  it.each(['owner-a', 'dispatcher-a'])('lets %s read a card and a page of them', async (uid) => {
    await seedCard(env);
    await assertSucceeds(getDoc(cardOf(as(uid))));
    await assertSucceeds(listCards(as(uid)));
  });

  it('lets the office ask for a card that does not exist', async () => {
    await assertSucceeds(getDoc(cardOf(as('dispatcher-a'))));
  });

  it('lets the office edit a card and keep the point with who put it there', async () => {
    await seedCard(env);
    await assertSucceeds(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a')));
  });

  it('lets the office move the point, signed by whoever moves it', async () => {
    await seedCard(env);
    const moved = officeEdit('owner-a', doorPoint('owner-a', { point: MOVED }));
    await assertSucceeds(updateDoc(cardOf(as('owner-a')), moved));
  });

  it('lets the office remove the point with its signature', async () => {
    await seedCard(env);
    const cleared = officeEdit('owner-a', { point: null, pointBy: null, pointAt: null });
    await assertSucceeds(updateDoc(cardOf(as('owner-a')), cleared));
  });

  it('lets the office edit a card saved before the consent and the last order existed', async () => {
    const { consentBy: _by, consentAt: _at, lastOrderAt: _last, ...older } = storedCard();
    await seedDoc(env, customerPath(A), older);
    await assertSucceeds(updateDoc(cardOf(as('dispatcher-a')), officeEdit('dispatcher-a')));
  });

  it.each(['owner-a', 'dispatcher-a'])('lets %s delete a card', async (uid) => {
    await seedCard(env);
    await assertSucceeds(deleteDoc(cardOf(as(uid))));
  });

  it('refuses a page without a limit or above the cap', async () => {
    await seedCard(env);
    await assertFails(listCards(as('owner-a'), A, null));
    await assertFails(listCards(as('owner-a'), A, CUSTOMERS_QUERY_LIMIT + 1));
  });
});

describe('the point keeps who put it there', () => {
  beforeEach(async () => {
    await seedCard(env);
  });

  it('refuses re-signing a point that did not move', async () => {
    const resigned = officeEdit('owner-a', { pointBy: 'owner-a', pointAt: serverTimestamp() });
    await assertFails(updateDoc(cardOf(as('owner-a')), resigned));
  });

  it('refuses a moved point that keeps the old signature', async () => {
    await assertFails(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', { point: MOVED })));
  });

  it.each([
    ['signed by someone else', { pointBy: 'driver-a' }],
    ['dated in the past', { pointAt: PAST }],
    ['off the globe', { point: { lat: 91, lng: 0 } }],
    ['with an extra coordinate', { point: { ...MOVED, alt: 3 } }],
  ])('refuses a new point %s', async (_case, change) => {
    const moved = officeEdit('owner-a', doorPoint('owner-a', { point: MOVED, ...change }));
    await assertFails(updateDoc(cardOf(as('owner-a')), moved));
  });

  it('refuses a removed point that keeps a signature', async () => {
    await assertFails(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', { point: null })));
  });

  it('refuses a new card whose point is signed by another or dated in the past', async () => {
    await env.clearFirestore();
    await seedWorld(env);
    await assertFails(save(as('owner-a'), officeCard('owner-a', { pointBy: 'dispatcher-a' })));
    await assertFails(save(as('owner-a'), officeCard('owner-a', { pointAt: PAST })));
    await assertFails(save(as('owner-a'), officeCard('owner-a', { point: null })));
  });
});

describe('the fields of a card', () => {
  /** A new card each time: a second save of the same phone would be an edit. */
  const owner = (change: Record<string, unknown>, phone = CARD_PHONE) =>
    save(as('owner-a'), officeCard('owner-a', { phone, ...change }), A, phone);

  it.each([
    ['name', CUSTOMER_NAME_MAX_LENGTH],
    ['addressLine', CUSTOMER_ADDRESS_MAX_LENGTH],
    ['reference', CUSTOMER_REFERENCE_MAX_LENGTH],
  ])('takes %s up to %i characters and refuses one more', async (field, max) => {
    await assertSucceeds(owner({ [field]: 'ñ'.repeat(max) }, OTHER_PHONE));
    await assertFails(owner({ [field]: 'ñ'.repeat(max + 1) }));
  });

  it.each(['name', 'addressLine', 'reference'])('refuses empty or invisible %s', async (field) => {
    await assertFails(owner({ [field]: '' }));
    await assertFails(owner({ [field]: ' Calle ' }));
    await assertFails(owner({ [field]: 'a\u200bb' }));
    await assertFails(owner({ [field]: '...' }));
    await assertFails(owner({ [field]: 42 }));
  });

  it('demands a name from the office', async () => {
    await assertFails(owner({ name: null }));
  });

  it('refuses a phone that is not the id, and an id that is not a phone', async () => {
    await assertFails(owner({ phone: OTHER_PHONE }));
    await assertFails(
      save(as('owner-a'), officeCard('owner-a', { phone: '12345678' }), A, '12345678'),
    );
    await assertFails(
      save(as('owner-a'), officeCard('owner-a', { phone: '+51900000002' }), A, '+51900000002'),
    );
  });

  it.each([
    ['someone else as the editor', { updatedBy: 'dispatcher-a' }],
    ['an old date', { updatedAt: PAST }],
    ['an extra field', { notes: 'Cliente de siempre' }],
    ['the consent confirmed by someone else', { consentBy: 'dispatcher-a' }],
    ['the consent dated in the past', { consentAt: PAST }],
    ['a last order in the past', { lastOrderAt: PAST }],
  ])('refuses a card with %s', async (_case, change) => {
    await assertFails(owner(change));
  });

  it.each([
    'name',
    'addressLine',
    'reference',
    'point',
    'pointBy',
    'pointAt',
    'updatedBy',
    'updatedAt',
    'phone',
    'consentBy',
    'consentAt',
    'lastOrderAt',
  ])('refuses a card without %s', async (field) => {
    await assertFails(save(as('owner-a'), without(officeCard('owner-a'), field)));
  });

  // Legal review 2026-12-21: who confirmed the yes, and the 12 months of keeping.
  it.each([
    ['the consent', { consentBy: 'owner-a', consentAt: serverTimestamp() }],
    ['the consent removed', { consentBy: null }],
    [
      'the last order moved to another date',
      { lastOrderAt: Timestamp.fromDate(new Date('2026-06-01T12:00:00Z')) },
    ],
    ['an extra field', { notes: 'Cliente de siempre' }],
  ])('refuses an edit that changes %s', async (_case, change) => {
    await seedCard(env);
    await assertFails(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', change)));
  });

  it('lets an edit renew the last order to now (a phone order saved the card)', async () => {
    await seedCard(env);
    const renewed = officeEdit('owner-a', { lastOrderAt: serverTimestamp() });
    await assertSucceeds(updateDoc(cardOf(as('owner-a')), renewed));
  });

  it('refuses an edit that changes the phone of the card', async () => {
    await seedCard(env);
    await assertFails(
      updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', { phone: OTHER_PHONE })),
    );
  });
});

describe('a driver at the door', () => {
  it('reads the card of the phone of the order it carries', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'onTheWay' });
    await assertSucceeds(getDoc(cardOf(as('driver-a'))));
  });

  it.each(['assigned', 'onTheWay', 'arrived'] as const)(
    'reads it while the order is %s',
    async (status) => {
      await seedCard(env);
      await seedCarried(env, { id: CARRIED, status });
      await assertSucceeds(getDoc(cardOf(as('driver-a'))));
    },
  );

  it('learns there is no card for that phone yet', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(getDoc(cardOf(as('driver-a'))));
  });

  it('saves the point of a stored card in arrived', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(savePoint(as('driver-a'), 'driver-a'));
  });

  it('moves a point another driver saved more than 30 s ago', async () => {
    await seedCard(env, A, { pointBy: OTHER_DRIVER });
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(savePoint(as('driver-a'), 'driver-a', { point: MOVED }));
  });

  it('saves the point of a card that had none', async () => {
    await seedCard(env, A, { point: null, pointBy: null, pointAt: null });
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(savePoint(as('driver-a'), 'driver-a'));
  });
});

describe('a driver anywhere else', () => {
  it.each(['pending', 'assigned', 'onTheWay', 'delivered', 'cancelled'] as const)(
    'cannot save the point while its order is %s',
    async (status) => {
      await seedCard(env);
      await seedCarried(env, { id: CARRIED, status });
      await assertFails(savePoint(as('driver-a'), 'driver-a'));
    },
  );

  // Security review 2026-12-21: in an app order the customer typed the phone.
  it('cannot read or move the card of the phone of an app order it carries', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived', origin: 'app' });
    await assertFails(getDoc(cardOf(as('driver-a'))));
    await assertFails(savePoint(as('driver-a'), 'driver-a'));
  });

  it('cannot create a card from an app order either', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived', origin: 'app' });
    await assertFails(save(as('driver-a'), doorCard('driver-a')));
  });

  // Legal review 2026-12-21: only the office creates a card, once the person said yes.
  it('cannot create a card at the door of its own phone order', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(save(as('driver-a'), doorCard('driver-a')));
  });

  it.each([
    ['5 s', 5_000],
    ['29 s', 29_000],
  ])('cannot move the point again %s after the previous one', async (_case, ago) => {
    const pointAt = Timestamp.fromMillis(Date.now() - ago);
    await seedCard(env, A, { pointAt });
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(savePoint(as('driver-a'), 'driver-a'));
  });

  it.each(['pending', 'delivered', 'cancelled'] as const)(
    'cannot read the card once the order is %s',
    async (status) => {
      await seedCard(env);
      await seedCarried(env, { id: CARRIED, status });
      await assertFails(getDoc(cardOf(as('driver-a'))));
    },
  );

  it('cannot read or save with an order its shift names but another driver carries', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived', orderOf: OTHER_DRIVER });
    await assertFails(getDoc(cardOf(as('driver-a'))));
    await assertFails(savePoint(as('driver-a'), 'driver-a'));
  });

  it('cannot read or save without a current order', async () => {
    await seedCard(env);
    await assertFails(getDoc(cardOf(as('driver-a'))));
    await assertFails(savePoint(as('driver-a'), 'driver-a'));
  });

  it('cannot read, save or create the card of another phone', async () => {
    await seedCard(env, A, {}, OTHER_PHONE);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(getDoc(cardOf(as('driver-a'), A, OTHER_PHONE)));
    await assertFails(updateDoc(cardOf(as('driver-a'), A, OTHER_PHONE), doorPoint('driver-a')));
    await assertFails(
      save(as('driver-a'), doorCard('driver-a', { phone: '900000073' }), A, '900000073'),
    );
  });

  it.each([
    ['the name', { name: 'Otra Persona' }],
    ['the address', { addressLine: 'Calle Dos 456' }],
    ['the reference', { reference: null }],
    ['the editor', { updatedBy: 'driver-a', updatedAt: serverTimestamp() }],
    ['the phone', { phone: OTHER_PHONE }],
    ['the consent', { consentBy: 'driver-a' }],
    ['the last order', { lastOrderAt: serverTimestamp() }],
  ])('cannot change %s with the point', async (_case, change) => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(savePoint(as('driver-a'), 'driver-a', change));
  });

  it.each([
    ['signed by someone else', { pointBy: OTHER_DRIVER }],
    ['dated in the past', { pointAt: PAST }],
    ['removed', { point: null, pointBy: null, pointAt: null }],
    ['off the globe', { point: { lat: 0, lng: 181 } }],
  ])('cannot save a point %s', async (_case, change) => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(savePoint(as('driver-a'), 'driver-a', change));
  });

  it('cannot list the book nor delete a card, even at the door', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(listCards(as('driver-a')));
    await assertFails(deleteDoc(cardOf(as('driver-a'))));
  });

  it('cannot save a whole card as the office does', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(save(as('driver-a'), officeCard('driver-a', { point: DOOR })));
  });

  it('is refused when switched off', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived', driver: INACTIVE_DRIVER });
    await assertFails(getDoc(cardOf(as(INACTIVE_DRIVER))));
    await assertFails(savePoint(as(INACTIVE_DRIVER), INACTIVE_DRIVER));
  });
});

describe('anyone outside the office', () => {
  beforeEach(async () => {
    await seedCard(env);
  });

  const outsiders: [string, () => Db][] = [
    ['a customer', () => as(CUSTOMER_UID)],
    ['a platform admin', () => as(ADMIN_UID)],
    ['a visitor', () => anonymous(env)],
    ['the owner of B', () => as('owner-b')],
    ['the dispatcher of B', () => as('dispatcher-b')],
  ];

  it.each(outsiders)('refuses %s reading, listing, writing and deleting', async (_who, db) => {
    await assertFails(getDoc(cardOf(db())));
    await assertFails(listCards(db()));
    await assertFails(save(db(), officeCard('owner-b')));
    await assertFails(updateDoc(cardOf(db()), officeEdit('owner-b')));
    await assertFails(deleteDoc(cardOf(db())));
  });

  it('refuses the driver of B with an order of B for the same phone', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived', driver: 'driver-b', d: B });
    await assertFails(getDoc(cardOf(as('driver-b'))));
    await assertFails(savePoint(as('driver-b'), 'driver-b'));
  });

  it('refuses the owner of A in the book of B', async () => {
    await seedCard(env, B);
    await assertFails(getDoc(cardOf(as('owner-a'), B)));
    await assertFails(listCards(as('owner-a'), B));
    await assertFails(save(as('owner-a'), officeCard('owner-a'), B));
    await assertFails(deleteDoc(cardOf(as('owner-a'), B)));
  });
});

describe('a read-only distributor', () => {
  beforeEach(async () => {
    await seedCard(env, SUSPENDED);
  });

  it('still lets its owner read the book', async () => {
    await assertSucceeds(getDoc(cardOf(as('owner-suspended'), SUSPENDED)));
    await assertSucceeds(listCards(as('owner-suspended'), SUSPENDED));
  });

  it('refuses its owner saving, editing or deleting a card', async () => {
    const db = as('owner-suspended');
    await assertFails(
      save(db, officeCard('owner-suspended', { phone: OTHER_PHONE }), SUSPENDED, OTHER_PHONE),
    );
    await assertFails(updateDoc(cardOf(db, SUSPENDED), officeEdit('owner-suspended')));
    await assertFails(deleteDoc(cardOf(db, SUSPENDED)));
  });

  it('refuses its driver saving the point at the door, and still lets it read', async () => {
    const id = orderId('cardSusp');
    await seedCarried(env, { id, status: 'arrived', driver: 'driver-suspended', d: SUSPENDED });
    await assertSucceeds(getDoc(cardOf(as('driver-suspended'), SUSPENDED)));
    await assertFails(savePoint(as('driver-suspended'), 'driver-suspended', {}, SUSPENDED));
  });
});

describe('the card goes with the phone order', () => {
  beforeEach(async () => {
    await seedCatalog(env, A);
  });

  const take = (uid: string, alsoSet: Record<string, Record<string, unknown>>) =>
    placeOrder(as(uid), {
      id: orderId('withCard'),
      order: phoneOrder(uid),
      contact: newContact(null),
      byRole: uid.split('-')[0],
      alsoSet,
    });

  it.each(['owner-a', 'dispatcher-a'])(
    'lets %s take the call and save the card in one batch',
    async (uid) => {
      await assertSucceeds(take(uid, { [customerPath(A)]: officeCard(uid) }));
    },
  );

  it('lets the office take the call and update a stored card in one batch', async () => {
    await seedCard(env);
    const updated = {
      ...officeCard('owner-a'),
      pointBy: 'dispatcher-a',
      pointAt: PAST,
      consentBy: 'dispatcher-a',
      consentAt: PAST,
    };
    await assertSucceeds(take('owner-a', { [customerPath(A)]: updated }));
  });

  it('refuses the whole batch when the card is not valid', async () => {
    await assertFails(take('owner-a', { [customerPath(A)]: officeCard('owner-a', { name: '' }) }));
  });

  it('refuses a driver taking a call, card or not', async () => {
    await seedShiftOf(env, 'driver-a');
    await assertFails(take('driver-a', { [customerPath(A)]: officeCard('driver-a') }));
  });
});
