// Attacks on the book of customers (PLAN 4.9, user 2026-12-21; distributors/{d}/customers/{phone}
// in firestore.rules), past what customers.rules.test.ts already proves: races of a driver that
// delivers, takes another order or rewrites its pointers in the same request as the point; the
// consent and the last order forged by the office; ids that are not mobiles; junk in the point;
// switched-off members; every read-only state on every path. Each refusal that could come from a
// broken setup is paired with the right write passing.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  GeoPoint,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  CARD_PHONE,
  customerPath,
  DOOR,
  officeCard,
  OTHER_PHONE,
  seedCard,
  seedCarried,
  storedCard,
} from './customer-helpers';
import {
  createEnv,
  type Db,
  daysFromNow,
  memberDoc,
  seedDoc,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId,
  entryPath,
  logEntry,
  newContact,
  orderId,
  orderPath,
  OTHER_DRIVER,
  PAST,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedContact,
  storedOrder,
} from './order-helpers';
import { pointerPath, shiftPath } from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const CARRIED = orderId('bookAtk');
const NEXT = orderId('bookNext');
const MOVED = { lat: -12.06, lng: -77.05 };
const OFF_DISPATCHER = 'dispatcher-a-off';
const OFF_OWNER = 'owner-a-off';

const as = (uid: string) => verified(env, uid);
const cardOf = (db: Db, d = A, phone = CARD_PHONE) => doc(db, customerPath(d, phone));
const doorPoint = (by: string, change: Record<string, unknown> = {}) => ({
  point: DOOR,
  pointBy: by,
  pointAt: serverTimestamp(),
  ...change,
});
const savePoint = (db: Db, by: string, change: Record<string, unknown> = {}, d = A) =>
  updateDoc(cardOf(db, d), doorPoint(by, change));
const officeEdit = (by: string, change: Record<string, unknown> = {}) => ({
  name: 'C. Persona Dos',
  updatedBy: by,
  updatedAt: serverTimestamp(),
  ...change,
});

/** driver-a delivers `id` (arrived, 2 × p00, Yape) with its log entry and shift count. */
function deliverWrites(db: Db, id: string) {
  const batch = writeBatch(db);
  const entry = entryId('bookDlv');
  batch.update(doc(db, orderPath(A, id)), {
    status: 'delivered',
    deliveredAt: serverTimestamp(),
    payment: { method: 'yape', amountCents: 10400 },
    updatedAt: serverTimestamp(),
    lastEntryId: entry,
  });
  batch.set(
    doc(db, entryPath(A, id, entry)),
    logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: 'driver-a',
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
  );
  batch.update(doc(db, shiftPath(A, shiftOf('driver-a'))), {
    soldLoad: { p00: 2 },
    lastDeliveredOrderId: id,
    updatedAt: serverTimestamp(),
  });
  return batch;
}

/** driver-a accepts the pending order `id`: the order, its entry and its shift naming it. */
function acceptWrites(db: Db, id: string, batch = writeBatch(db)) {
  const entry = entryId('bookAcc');
  batch.update(doc(db, orderPath(A, id)), {
    status: 'assigned',
    driverUid: 'driver-a',
    shiftId: shiftOf('driver-a'),
    assignedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastEntryId: entry,
  });
  batch.set(
    doc(db, entryPath(A, id, entry)),
    logEntry({
      from: 'pending',
      to: 'assigned',
      byUid: 'driver-a',
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
  );
  batch.update(doc(db, shiftPath(A, shiftOf('driver-a'))), {
    currentOrderId: id,
    updatedAt: serverTimestamp(),
  });
  return batch;
}

/** A pending phone order for `phone`, which a driver on an approved shift may accept. */
async function seedPendingPhoneOrder(id: string, phone: string) {
  await seedOrder(
    env,
    id,
    storedOrder('pending', { origin: 'phone', customerUid: null, createdBy: 'dispatcher-a' }),
  );
  await seedDoc(env, contactPath(A, id), storedContact(null, { customerPhone: phone }));
}

beforeAll(async () => {
  env = await createEnv('phase4-customer-book-attacks');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedDrivers(env);
});

describe('races of a driver at the door', () => {
  beforeEach(async () => {
    await seedCatalog(env, A);
    await seedCard(env);
  });

  it('delivering alone passes (the setup of the races below is sound)', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(deliverWrites(as('driver-a'), CARRIED).commit());
  });

  // get() in carriesThisPhone sees the order before the request: still arrived. The driver is at
  // that door for that phone either way, so this is accepted behaviour, not a hole; it is pinned
  // here so a change to getAfter() is a decision, not an accident.
  it('lets the delivery and the point of that same phone go in one batch', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    const db = as('driver-a');
    const batch = deliverWrites(db, CARRIED);
    batch.update(cardOf(db), doorPoint('driver-a'));
    await assertSucceeds(batch.commit());
  });

  it('refuses the point once the delivery went through in an earlier request', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(deliverWrites(as('driver-a'), CARRIED).commit());
    await assertFails(savePoint(as('driver-a'), 'driver-a'));
  });

  // Delivering and accepting in one batch already runs out of the 1 000 expressions, so the
  // delivery goes first: then the shift still names the delivered order while the batch accepts
  // the next one and touches its card.
  it('refuses the point of the next phone in the batch that takes it after a delivery', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await seedCard(env, A, {}, OTHER_PHONE);
    await seedPendingPhoneOrder(NEXT, OTHER_PHONE);
    const db = as('driver-a');
    await assertSucceeds(deliverWrites(db, CARRIED).commit());
    const batch = acceptWrites(db, NEXT);
    batch.update(cardOf(db, A, OTHER_PHONE), doorPoint('driver-a'));
    await assertFails(batch.commit());
    await assertSucceeds(acceptWrites(db, NEXT).commit());
    // Assigned now, not at the door yet: still no point.
    await assertFails(updateDoc(cardOf(db, A, OTHER_PHONE), doorPoint('driver-a')));
  });

  it('refuses the point of a phone whose order the driver accepts in the same batch', async () => {
    await seedCard(env, A, {}, OTHER_PHONE);
    await seedPendingPhoneOrder(NEXT, OTHER_PHONE);
    const db = as('driver-a');
    const batch = acceptWrites(db, NEXT);
    batch.update(cardOf(db, A, OTHER_PHONE), doorPoint('driver-a'));
    await assertFails(batch.commit());
    await assertSucceeds(acceptWrites(db, NEXT).commit());
  });

  it('refuses the driver whose order was given to another driver while its shift names it', async () => {
    await seedCarried(env, { id: CARRIED, status: 'assigned', orderOf: OTHER_DRIVER });
    await seedShiftOf(env, OTHER_DRIVER, { currentOrderId: CARRIED });
    await assertFails(getDoc(cardOf(as('driver-a'))));
    await assertSucceeds(getDoc(cardOf(as(OTHER_DRIVER))));
  });
});

describe('a driver rewriting its own pointers to reach another order', () => {
  beforeEach(async () => {
    await seedCard(env);
  });

  it('cannot point its driverShifts at the shift of the driver who carries that phone', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived', driver: OTHER_DRIVER });
    const db = as('driver-a');
    const batch = writeBatch(db);
    batch.set(doc(db, pointerPath(A, 'driver-a')), {
      shiftId: shiftOf(OTHER_DRIVER),
      updatedAt: serverTimestamp(),
    });
    batch.update(cardOf(db), doorPoint('driver-a'));
    await assertFails(batch.commit());
  });

  it('cannot name the arrived phone order of another driver as its current order', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived', driver: OTHER_DRIVER });
    const db = as('driver-a');
    const batch = writeBatch(db);
    batch.update(doc(db, shiftPath(A, shiftOf('driver-a'))), {
      currentOrderId: CARRIED,
      updatedAt: serverTimestamp(),
    });
    batch.update(cardOf(db), doorPoint('driver-a'));
    await assertFails(batch.commit());
  });

  it('cannot name its own old arrived phone order from a shift that no longer names it', async () => {
    // Its order, arrived, but the shift moved on to nothing: only the shift may name it again.
    await seedOrder(
      env,
      CARRIED,
      storedOrder('arrived', { origin: 'phone', customerUid: null, createdBy: 'dispatcher-a' }),
    );
    const db = as('driver-a');
    await assertFails(
      updateDoc(doc(db, shiftPath(A, shiftOf('driver-a'))), {
        currentOrderId: CARRIED,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(savePoint(db, 'driver-a'));
  });
});

describe('the consent and the last order, forged by the office', () => {
  beforeEach(async () => {
    await seedCard(env);
  });

  it.each([
    ['consentAt renewed to now alone', { consentAt: serverTimestamp() }],
    ['consentBy handed to another member', { consentBy: 'owner-a' }],
    ['consentBy set to null', { consentBy: null }],
    ['consentAt set to null', { consentAt: null }],
    ['lastOrderAt in the future', { lastOrderAt: daysFromNow(30) }],
    ['lastOrderAt further in the past', { lastOrderAt: Timestamp.fromMillis(PAST.toMillis() - 1) }],
    ['lastOrderAt one year back', { lastOrderAt: daysFromNow(-365) }],
    ['lastOrderAt as null', { lastOrderAt: null }],
    ['lastOrderAt as a number', { lastOrderAt: Date.now() }],
  ])('refuses an edit with %s', async (_case, change) => {
    await assertFails(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', change)));
  });

  it('refuses removing lastOrderAt from a card that has it', async () => {
    const { lastOrderAt: _gone, ...rest } = storedCard();
    await assertFails(
      setDoc(cardOf(as('owner-a')), {
        ...rest,
        name: 'C. Persona Dos',
        updatedBy: 'owner-a',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it.each([
    ['in the future', daysFromNow(30)],
    ['in the past', daysFromNow(-1)],
  ])('refuses a new card with lastOrderAt %s', async (_case, lastOrderAt) => {
    await assertFails(
      setDoc(cardOf(as('owner-a'), A, OTHER_PHONE), {
        ...officeCard('owner-a', { phone: OTHER_PHONE }),
        lastOrderAt,
      }),
    );
  });

  it('refuses consentAt in the future on a new card', async () => {
    await assertFails(
      setDoc(
        cardOf(as('owner-a'), A, OTHER_PHONE),
        officeCard('owner-a', { phone: OTHER_PHONE, consentAt: daysFromNow(1) }),
      ),
    );
  });

  // Rule 10 (fields added later): an older card keeps no consent, and the office cannot write one
  // afterwards with an edit. By design: the card would have to be deleted and saved again.
  it('refuses writing a consent into an older card that had none', async () => {
    const { consentBy: _by, consentAt: _at, ...older } = storedCard();
    await seedDoc(env, customerPath(A), older);
    await assertFails(
      updateDoc(
        cardOf(as('owner-a')),
        officeEdit('owner-a', { consentBy: 'owner-a', consentAt: serverTimestamp() }),
      ),
    );
  });

  it('refuses the phone-order batch rewriting the consent of a stored card', async () => {
    await seedCatalog(env, A);
    await assertFails(
      placeOrder(as('owner-a'), {
        id: orderId('consent'),
        order: phoneOrder('owner-a'),
        contact: newContact(null),
        byRole: 'owner',
        alsoSet: {
          [customerPath(A)]: officeCard('owner-a', { pointBy: 'dispatcher-a', pointAt: PAST }),
        },
      }),
    );
  });
});

describe('ids and phones that are not a mobile', () => {
  it.each([
    ['with +51', '+51900000002'],
    ['with a leading space', ' 900000002'],
    ['with inner spaces', '900 000 002'],
    ['of 8 digits', '90000000'],
    ['of 10 digits', '9000000021'],
    ['starting with 8', '800000002'],
    ['with a dash', '900-000-02'],
    ['with letters', '90000000a'],
  ])('refuses a card whose id is a phone %s', async (_case, id) => {
    await assertFails(setDoc(cardOf(as('owner-a'), A, id), officeCard('owner-a', { phone: id })));
  });

  it('refuses the phone as a number, even equal to the id', async () => {
    await assertFails(setDoc(cardOf(as('owner-a')), officeCard('owner-a', { phone: 900000002 })));
    await assertSucceeds(setDoc(cardOf(as('owner-a')), officeCard('owner-a')));
  });

  it('refuses an edit of a stored card whose id is not a mobile', async () => {
    await seedDoc(env, customerPath(A, '+51900000002'), storedCard({ phone: '+51900000002' }));
    await assertFails(updateDoc(cardOf(as('owner-a'), A, '+51900000002'), officeEdit('owner-a')));
  });

  // By design: the office may save any card the person agreed to; the order and the card are not
  // tied in the rules. Pinned so the decision is visible (informational).
  it('lets the phone order save a card for a phone other than its contact', async () => {
    await seedCatalog(env, A);
    await assertSucceeds(
      placeOrder(as('owner-a'), {
        id: orderId('otherPh'),
        order: phoneOrder('owner-a'),
        contact: newContact(null),
        byRole: 'owner',
        alsoSet: { [customerPath(A, OTHER_PHONE)]: officeCard('owner-a', { phone: OTHER_PHONE }) },
      }),
    );
  });
});

describe('junk in the point', () => {
  const JUNK: [string, unknown][] = [
    ['text coordinates', { lat: '-12.05', lng: '-77.04' }],
    ['NaN latitude', { lat: Number.NaN, lng: -77.04 }],
    ['NaN longitude', { lat: -12.05, lng: Number.NaN }],
    ['infinite latitude', { lat: Number.POSITIVE_INFINITY, lng: -77.04 }],
    ['latitude -91', { lat: -91, lng: -77.04 }],
    ['longitude -181', { lat: -12.05, lng: -181 }],
    ['a missing longitude', { lat: -12.05 }],
    ['null coordinates', { lat: null, lng: null }],
    ['an extra field', { lat: -12.05, lng: -77.04, accuracy: 5 }],
    ['an array', [-12.05, -77.04]],
    ['a text', '-12.05,-77.04'],
    ['a Firestore GeoPoint', new GeoPoint(-12.05, -77.04)],
    ['a boolean coordinate', { lat: true, lng: -77.04 }],
  ];

  it.each(JUNK)('refuses the office saving a card with %s', async (_case, point) => {
    await assertFails(setDoc(cardOf(as('owner-a')), officeCard('owner-a', { point })));
  });

  it.each(JUNK)('refuses the office moving a point to %s', async (_case, point) => {
    await seedCard(env);
    await assertFails(
      updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', doorPoint('owner-a', { point }))),
    );
  });

  it.each(JUNK)('refuses the driver at the door saving %s', async (_case, point) => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(savePoint(as('driver-a'), 'driver-a', { point }));
  });

  it('takes the edge of the globe and a whole number from the driver', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertSucceeds(savePoint(as('driver-a'), 'driver-a', { point: { lat: -90, lng: 180 } }));
  });
});

describe('null where text must be', () => {
  beforeEach(async () => {
    await seedCard(env);
  });

  it.each(['name', 'phone', 'updatedBy', 'updatedAt'])(
    'refuses an office edit with %s set to null',
    async (field) => {
      await assertFails(updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', { [field]: null })));
    },
  );

  it.each(['name', 'phone', 'updatedBy'])(
    'refuses a new card with %s set to null',
    async (field) => {
      await assertFails(
        setDoc(
          cardOf(as('owner-a'), A, OTHER_PHONE),
          officeCard('owner-a', { phone: OTHER_PHONE, [field]: null }),
        ),
      );
    },
  );

  it('refuses a driver writing null over the point signature with a point', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(savePoint(as('driver-a'), 'driver-a', { pointBy: null }));
    await assertFails(savePoint(as('driver-a'), 'driver-a', { pointAt: null }));
  });

  it('refuses a name made of a huge text', async () => {
    await assertFails(
      updateDoc(cardOf(as('owner-a')), officeEdit('owner-a', { name: 'a'.repeat(100_000) })),
    );
  });
});

describe('a switched-off member, another session, another distributor', () => {
  beforeEach(async () => {
    await seedCard(env);
    await seedDoc(
      env,
      `distributors/${A}/members/${OFF_DISPATCHER}`,
      memberDoc(A, OFF_DISPATCHER, 'dispatcher', {
        active: false,
        createdAt: PAST,
        updatedAt: PAST,
      }),
    );
    await seedDoc(
      env,
      `distributors/${A}/members/${OFF_OWNER}`,
      memberDoc(A, OFF_OWNER, 'owner', { active: false, createdAt: PAST, updatedAt: PAST }),
    );
  });

  it.each([OFF_DISPATCHER, OFF_OWNER])(
    'refuses %s reading, creating, editing and deleting',
    async (uid) => {
      const db = as(uid);
      await assertFails(getDoc(cardOf(db)));
      await assertFails(
        setDoc(cardOf(db, A, OTHER_PHONE), officeCard(uid, { phone: OTHER_PHONE })),
      );
      await assertFails(updateDoc(cardOf(db), officeEdit(uid)));
      await assertFails(deleteDoc(cardOf(db)));
    },
  );

  it('refuses the office through a session that did not come in through Google', async () => {
    const db = verifiedThrough(env, 'owner-a', 'password');
    await assertFails(getDoc(cardOf(db)));
    await assertFails(updateDoc(cardOf(db), officeEdit('owner-a')));
    await assertFails(deleteDoc(cardOf(db)));
  });

  it('refuses the driver at the door through a session that did not come in through Google', async () => {
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    const db = verifiedThrough(env, 'driver-a', 'password');
    await assertFails(getDoc(cardOf(db)));
    await assertFails(savePoint(db, 'driver-a'));
  });

  it('refuses the owner of B signing an edit of A as itself', async () => {
    await assertFails(updateDoc(cardOf(as('owner-b')), officeEdit('owner-b')));
  });

  it('refuses a dispatcher of A writing into B from a phone-order batch of A', async () => {
    await seedCatalog(env, A);
    await assertFails(
      placeOrder(as('dispatcher-a'), {
        id: orderId('intoB'),
        order: phoneOrder('dispatcher-a'),
        contact: newContact(null),
        byRole: 'dispatcher',
        alsoSet: { [customerPath(WORLD.b.d)]: officeCard('dispatcher-a') },
      }),
    );
  });
});

describe('every read-only distributor on every path', () => {
  const READ_ONLY = [
    ['expired trial', WORLD.expired.d, 'owner-expired', 'driver-expired'],
    ['past due', WORLD.pastDue.d, 'owner-past-due', null],
    ['suspended', WORLD.suspended.d, 'owner-suspended', 'driver-suspended'],
  ] as const;

  it.each(READ_ONLY)('%s: the owner reads but never writes', async (_case, d, owner) => {
    await seedCard(env, d);
    const db = as(owner);
    await assertSucceeds(getDoc(cardOf(db, d)));
    await assertFails(
      setDoc(cardOf(db, d, OTHER_PHONE), officeCard(owner, { phone: OTHER_PHONE })),
    );
    await assertFails(updateDoc(cardOf(db, d), officeEdit(owner)));
    await assertFails(
      updateDoc(cardOf(db, d), officeEdit(owner, doorPoint(owner, { point: MOVED }))),
    );
    await assertFails(
      updateDoc(cardOf(db, d), officeEdit(owner, { lastOrderAt: serverTimestamp() })),
    );
    await assertFails(deleteDoc(cardOf(db, d)));
  });

  it.each(READ_ONLY.filter(([, , , driver]) => driver !== null))(
    '%s: the driver at the door reads but never saves the point',
    async (_case, d, _owner, driver) => {
      const uid = String(driver);
      await seedCard(env, d);
      await seedCarried(env, { id: CARRIED, status: 'arrived', driver: uid, d });
      await assertSucceeds(getDoc(cardOf(as(uid), d)));
      await assertFails(savePoint(as(uid), uid, {}, d));
    },
  );

  it('the trial still running writes, so the refusals above come from read-only', async () => {
    const d = WORLD.trial.d;
    await assertSucceeds(setDoc(cardOf(as('owner-trial'), d), officeCard('owner-trial')));
  });

  it('the phone-order batch with a card is refused in a suspended distributor', async () => {
    const d = WORLD.suspended.d;
    await seedCatalog(env, d);
    await assertFails(
      placeOrder(as('owner-suspended'), {
        d,
        id: orderId('suspCard'),
        order: phoneOrder('owner-suspended'),
        contact: newContact(null),
        byRole: 'owner',
        alsoSet: { [customerPath(d)]: officeCard('owner-suspended') },
      }),
    );
  });
});

describe('the time of the point', () => {
  it('refuses the office dating a new point in the future', async () => {
    await seedCard(env);
    await assertFails(
      updateDoc(
        cardOf(as('owner-a')),
        officeEdit('owner-a', doorPoint('owner-a', { point: MOVED, pointAt: daysFromNow(1) })),
      ),
    );
  });

  it('refuses the driver dating its point in the future to block the next one', async () => {
    await seedCard(env);
    await seedCarried(env, { id: CARRIED, status: 'arrived' });
    await assertFails(
      savePoint(as('driver-a'), 'driver-a', { pointAt: Timestamp.fromMillis(Date.now() + 60_000) }),
    );
  });
});
