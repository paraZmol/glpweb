// User decision 2026-11-22 (d): before accepting, a driver with an approved shift sees only the
// products, the zone and the promised time of a pending order; the customer's name, phone,
// address and pin live in `orderContacts/{orderId}`, which its customer and the office read
// always and a driver only while the order is with it (assigned, onTheWay, arrived). Once the
// order is delivered, cancelled, taken off it or given to another driver, the driver reads it no
// more (least data). The log follows the contact: a note may name the person.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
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
import { zoneOf } from '../../src/domain/orders/contact';
import { type OrderStatus, WITH_DRIVER } from '../../src/domain/orders/status';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  memberDoc,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId,
  entryPath,
  INSIDE,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  orderId,
  orderPath,
  OTHER_DRIVER,
  PAST,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  shiftOf,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const OTHER_CUSTOMER = 'customer-2';
/** A driver of A that never opened a shift. */
const NO_SHIFT_DRIVER = 'driver-a3';

const PENDING = orderId('pending');
const CARRIED = orderId('carried');
const DELIVERED = orderId('delivered');
const CANCELLED = orderId('cancelled');
/** Taken off driver-a: back to pending, no driver. */
const TAKEN_OFF = orderId('takenOff');
/** Given to another driver. */
const REASSIGNED = orderId('reassigned');
const IN_B = orderId('inB');

const customer = () => verified(env, CUSTOMER_UID);
const as = (uid: string) => verified(env, uid);
const readContact = (db: Db, id: string, d = A) => getDoc(doc(db, contactPath(d, id)));
const contacts = (db: Db, d = A) => collection(db, `distributors/${d}/orderContacts`);

beforeAll(async () => {
  env = await createEnv('order-contacts');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedProfile(env, OTHER_CUSTOMER);
  await seedCatalog(env, A);
  await seedCatalog(env, B);
  await seedDrivers(env);
  await seedDoc(
    env,
    `distributors/${A}/members/${NO_SHIFT_DRIVER}`,
    memberDoc(A, NO_SHIFT_DRIVER, 'driver', { createdAt: PAST, updatedAt: PAST }),
  );
  await seedOrder(env, PENDING, storedOrder('pending'));
  await seedOrder(env, CARRIED, storedOrder('assigned'));
  await seedOrder(env, DELIVERED, storedOrder('delivered'));
  await seedOrder(env, CANCELLED, storedOrder('cancelled', { driverUid: 'driver-a' }));
  await seedOrder(env, TAKEN_OFF, storedOrder('pending'));
  await seedOrder(
    env,
    REASSIGNED,
    storedOrder('assigned', { driverUid: OTHER_DRIVER, shiftId: shiftOf(OTHER_DRIVER) }),
  );
  await seedOrder(env, IN_B, storedOrder('assigned', { driverUid: 'driver-b' }), B);
});

describe('who reads the contact of an order', () => {
  it('its customer, in every status, also listing its own with the filter', async () => {
    for (const id of [PENDING, CARRIED, DELIVERED, CANCELLED, TAKEN_OFF, REASSIGNED]) {
      await assertSucceeds(readContact(customer(), id));
    }
    await assertSucceeds(
      getDocs(query(contacts(customer()), where('customerUid', '==', CUSTOMER_UID), limit(50))),
    );
    await assertFails(getDocs(query(contacts(customer()), limit(50))));
    await assertFails(
      getDocs(query(contacts(customer()), where('customerUid', '==', CUSTOMER_UID), limit(51))),
    );
  });

  it('not another customer', async () => {
    await assertFails(readContact(as(OTHER_CUSTOMER), PENDING));
    await assertFails(
      getDocs(query(contacts(as(OTHER_CUSTOMER)), where('customerUid', '==', CUSTOMER_UID))),
    );
  });

  it('the owner and the dispatcher, always, also a page of orders by id', async () => {
    for (const uid of ['owner-a', 'dispatcher-a']) {
      for (const id of [PENDING, CARRIED, DELIVERED, CANCELLED, REASSIGNED]) {
        await assertSucceeds(readContact(as(uid), id));
      }
      const page = query(
        contacts(as(uid)),
        where(documentId(), 'in', [PENDING, CARRIED, DELIVERED]),
        limit(3),
      );
      await assertSucceeds(getDocs(page));
      await assertFails(getDocs(query(contacts(as(uid)), limit(51))));
    }
  });

  it.each(WITH_DRIVER.map((status) => [status]))(
    'the driver carrying it while it is %s',
    async (status) => {
      await seedOrder(env, CARRIED, storedOrder(status as OrderStatus));
      await assertSucceeds(readContact(as('driver-a'), CARRIED));
    },
  );

  it('not the driver once it was delivered, cancelled, taken off it or given to another', async () => {
    for (const id of [DELIVERED, CANCELLED, TAKEN_OFF, REASSIGNED]) {
      await assertFails(readContact(as('driver-a'), id));
    }
  });

  it('not another driver with an approved shift: it reads the pending order, not who it is for', async () => {
    const other = () => as(OTHER_DRIVER);
    await assertSucceeds(getDoc(doc(other(), orderPath(A, PENDING))));
    await assertFails(readContact(other(), PENDING));
    await assertFails(readContact(other(), CARRIED));
    await assertSucceeds(readContact(other(), REASSIGNED));
  });

  it('not a driver without a shift: neither the pending order nor its contact', async () => {
    await assertFails(getDoc(doc(as(NO_SHIFT_DRIVER), orderPath(A, PENDING))));
    await assertFails(readContact(as(NO_SHIFT_DRIVER), PENDING));
  });

  it('never a driver listing contacts, not even of the order it carries', async () => {
    const mine = query(contacts(as('driver-a')), where(documentId(), 'in', [CARRIED]), limit(1));
    await assertFails(getDocs(mine));
  });

  it('nobody of another distributor', async () => {
    for (const uid of ['owner-b', 'dispatcher-b', 'driver-b']) {
      await assertFails(readContact(as(uid), CARRIED));
      await assertFails(getDocs(query(contacts(as(uid)), limit(10))));
    }
    await assertFails(readContact(as('driver-a'), IN_B, B));
    await assertSucceeds(readContact(as('driver-b'), IN_B, B));
  });

  it('also while the distributor is read-only', async () => {
    const d = WORLD.suspended.d;
    const id = orderId('susp');
    await seedOrder(env, id, storedOrder('assigned', { driverUid: 'driver-suspended' }), d);
    await assertSucceeds(readContact(as('owner-suspended'), id, d));
    await assertSucceeds(readContact(as('driver-suspended'), id, d));
    await assertSucceeds(readContact(customer(), id, d));
  });

  it('not an anonymous visitor nor a session that did not come in through Google', async () => {
    await assertFails(readContact(anonymous(env), PENDING));
    await assertFails(readContact(verifiedThrough(env, CUSTOMER_UID, 'password'), PENDING));
    await assertFails(readContact(verifiedThrough(env, 'owner-a', 'password'), PENDING));
  });
});

describe('the log follows the contact', () => {
  const entry = (id: string) => entryPath(A, id, entryId('seeded'));

  it('the driver reads the log of the order it carries, not once it left it', async () => {
    await assertSucceeds(getDoc(doc(as('driver-a'), entry(CARRIED))));
    for (const id of [DELIVERED, CANCELLED, TAKEN_OFF, REASSIGNED]) {
      await assertFails(getDoc(doc(as('driver-a'), entry(id))));
    }
  });

  it('a driver on its shift does not read the log of a pending order', async () => {
    await assertFails(getDoc(doc(as(OTHER_DRIVER), entry(PENDING))));
    const log = collection(as(OTHER_DRIVER), `${orderPath(A, PENDING)}/history`);
    await assertFails(getDocs(query(log, limit(50))));
  });

  it('its customer and the office read it in every status', async () => {
    for (const id of [PENDING, DELIVERED, CANCELLED]) {
      await assertSucceeds(getDoc(doc(customer(), entry(id))));
      await assertSucceeds(getDoc(doc(as('dispatcher-a'), entry(id))));
    }
  });
});

describe('a driver gets the contact by taking the order, and loses it when it leaves', () => {
  /** driver-a accepts PENDING through the rules (PLAN 4.5). */
  const accept = () =>
    moveOrder(as('driver-a'), {
      id: PENDING,
      patch: {
        status: 'assigned',
        driverUid: 'driver-a',
        shiftId: shiftOf('driver-a'),
        assignedAt: serverTimestamp(),
      },
      entry: logEntry({
        from: 'pending',
        to: 'assigned',
        byUid: 'driver-a',
        byRole: 'driver',
        driverUid: 'driver-a',
      }),
      entryLabel: 'accept',
      shift: shiftOf('driver-a'),
    });

  it('after accepting, then not after the office takes it off', async () => {
    await assertFails(readContact(as('driver-a'), PENDING));
    await assertSucceeds(accept());
    await assertSucceeds(readContact(as('driver-a'), PENDING));
    await assertSucceeds(
      moveOrder(as('dispatcher-a'), {
        id: PENDING,
        patch: { status: 'pending', driverUid: null, shiftId: null, assignedAt: null },
        entry: logEntry({
          from: 'assigned',
          to: 'pending',
          byUid: 'dispatcher-a',
          byRole: 'dispatcher',
          previousDriverUid: 'driver-a',
          note: 'No contesta',
        }),
        entryLabel: 'off',
      }),
    );
    await assertFails(readContact(as('driver-a'), PENDING));
  });

  it('after accepting, then not after it is cancelled', async () => {
    await assertSucceeds(accept());
    await assertSucceeds(
      moveOrder(as('owner-a'), {
        id: PENDING,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'duplicate' },
        },
        entry: logEntry({
          from: 'assigned',
          to: 'cancelled',
          byUid: 'owner-a',
          byRole: 'owner',
          driverUid: 'driver-a',
          reason: 'duplicate',
        }),
        entryLabel: 'cancel',
      }),
    );
    await assertFails(readContact(as('driver-a'), PENDING));
  });

  // PLAN §11, 2026-11-28: the note of a cancellation lives only in the log.
  it('after it is cancelled with a note, it reads the order without the note, not the log', async () => {
    const note = 'La señora Persona ya no vive ahí';
    await assertSucceeds(accept());
    await assertSucceeds(
      moveOrder(as('dispatcher-a'), {
        id: PENDING,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'other' },
        },
        entry: logEntry({
          from: 'assigned',
          to: 'cancelled',
          byUid: 'dispatcher-a',
          byRole: 'dispatcher',
          driverUid: 'driver-a',
          reason: 'other',
          note,
        }),
        entryLabel: 'noted',
      }),
    );
    const entryOf = (db: Db) => doc(db, entryPath(A, PENDING, entryId('noted')));
    const logOf = (db: Db) => query(collection(db, `${orderPath(A, PENDING)}/history`), limit(50));

    const order = await assertSucceeds(getDoc(doc(as('driver-a'), orderPath(A, PENDING))));
    expect(order.data()).toMatchObject({ status: 'cancelled', driverUid: 'driver-a' });
    expect(order.data()?.cancellation).toEqual({ reason: 'other' });
    expect(JSON.stringify(order.data())).not.toContain(note);
    await assertFails(getDoc(entryOf(as('driver-a'))));
    await assertFails(getDocs(logOf(as('driver-a'))));
    for (const db of [customer(), as('owner-a'), as('dispatcher-a')]) {
      const entry = await assertSucceeds(getDoc(entryOf(db)));
      expect(entry.data()).toMatchObject({ reason: 'other', note });
    }
  });
});

describe('writing a contact', () => {
  const order = (change: Record<string, unknown> = {}) => newOrder(CUSTOMER_UID, change);
  const place = (contact: Record<string, unknown> | null, change: Record<string, unknown> = {}) =>
    placeOrder(customer(), { order: order(change), contact });
  const contact = (change: Record<string, unknown> = {}) => newContact(CUSTOMER_UID, change);

  it('goes with its order, in the same request', async () => {
    await assertSucceeds(place(contact()));
  });

  // The most this rule evaluates: it guards the limit of 1 000 expressions (PLAN §11).
  it('takes the longest contact, from the app and by phone', async () => {
    const longest = {
      customerName: 'Ñ'.repeat(80),
      address: { point: INSIDE, line: 'Á'.repeat(160), reference: 'É'.repeat(160) },
    };
    // PLAN 6.1: an app contact carries its tracking key too.
    await assertSucceeds(place(contact({ ...longest, trackingKey: 'Track000000000000001' })));
    await assertSucceeds(
      placeOrder(as('dispatcher-a'), {
        id: orderId('longPhone'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
        contact: newContact(null, longest),
      }),
    );
  });

  it('refuses an order without its contact', async () => {
    await assertFails(place(null));
  });

  it('refuses a contact alone, for an order that already exists or for none', async () => {
    const db = customer();
    await assertFails(setDoc(doc(db, contactPath(A, orderId('none'))), contact()));
    await assertFails(setDoc(doc(db, contactPath(A, PENDING)), contact()));
    await assertFails(
      setDoc(doc(as('owner-a'), contactPath(A, orderId('none'))), newContact(null)),
    );
  });

  // The account scripts delete the contact of a customer that leaves: nobody may write it again.
  // Everything but the age of the order is right, so only `order.createdAt` refuses it.
  it('refuses a contact for an order created before whose contact is gone', async () => {
    const old = orderId('old');
    await seedDoc(env, orderPath(A, old), storedOrder('delivered'));
    for (const db of [customer(), verified(env, OTHER_CUSTOMER), as('owner-a'), as('driver-a')]) {
      await assertFails(setDoc(doc(db, contactPath(A, old)), contact()));
    }
  });

  it.each([
    ['another customer', { customerUid: OTHER_CUSTOMER }],
    ['no customer', { customerUid: null }],
    ['a blank name', { customerName: ' ' }],
    ['a name too long', { customerName: 'N'.repeat(81) }],
    ['a phone that is not one', { customerPhone: '12345' }],
    ['an address without a point', { address: { line: 'Calle Uno 123', reference: null } }],
    ['a blank address', { address: { point: INSIDE, line: ' ', reference: null } }],
    ['a blank reference', { address: { point: INSIDE, line: 'Calle Uno 123', reference: ' ' } }],
    [
      'an address with an extra field',
      { address: { point: INSIDE, line: 'Calle Uno 123', reference: null, floor: 2 } },
    ],
    ['another time', { createdAt: PAST }],
    ['an extra field', { email: 'x@example.com' }],
  ])('refuses a contact with %s', async (_case, change) => {
    await assertFails(place(contact(change)));
  });

  it('refuses a contact missing a field', async () => {
    const withoutPhone = Object.entries(contact()).filter(([key]) => key !== 'customerPhone');
    await assertFails(place(Object.fromEntries(withoutPhone)));
  });

  it.each([
    ['the pin itself', INSIDE],
    ['the next cell north', { lat: zoneOf(INSIDE).lat + 0.01, lng: zoneOf(INSIDE).lng }],
    ['the next cell west', { lat: zoneOf(INSIDE).lat, lng: zoneOf(INSIDE).lng - 0.01 }],
    ['the corner of the cell', { lat: zoneOf(INSIDE).lat + 0.005, lng: zoneOf(INSIDE).lng }],
    ['an extra field', { ...zoneOf(INSIDE), label: 'Centro' }],
    ['text', { lat: String(zoneOf(INSIDE).lat), lng: zoneOf(INSIDE).lng }],
  ])('refuses a zone that is %s', async (_case, zone) => {
    await assertFails(place(contact(), { zone }));
  });

  it('takes the zone of the contact point near a cell edge', async () => {
    const point = { lat: -12.050001, lng: -77.049999 };
    await assertSucceeds(
      placeOrder(customer(), {
        order: newOrder(CUSTOMER_UID, {}, point),
        contact: newContact(CUSTOMER_UID, {}, point),
      }),
    );
  });

  it('refuses a contact whose point is another than the one of the zone and the time', async () => {
    const far = { lat: INSIDE.lat - 0.02, lng: INSIDE.lng };
    await assertFails(place(newContact(CUSTOMER_UID, {}, far)));
  });

  it('a phone order: the office writes it with no customer account', async () => {
    const phone = (customerUid: unknown) =>
      placeOrder(as('dispatcher-a'), {
        id: orderId(customerUid === null ? 'phoneN' : 'phoneU'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
        contact: newContact(customerUid),
      });
    await assertFails(phone('dispatcher-a'));
    await assertSucceeds(phone(null));
  });

  it('is never rewritten nor deleted from the app', async () => {
    const path = contactPath(A, PENDING);
    for (const db of [customer(), as('owner-a'), as('dispatcher-a')]) {
      await assertFails(updateDoc(doc(db, path), { customerPhone: '900000099' }));
      await assertFails(deleteDoc(doc(db, path)));
    }
    await seedOrder(env, PENDING, storedOrder('assigned'));
    await assertFails(updateDoc(doc(as('driver-a'), path), { customerName: 'Otra' }));
  });
});
