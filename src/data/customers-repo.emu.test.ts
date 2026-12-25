// PLAN 4.9 (user 2026-12-21): the book of customers against the emulators. The seed gives A a
// phone order (`assignedA`, for 900000053) that driver A carries, named by its approved shift.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { DoorPointError } from '../domain/customers/door-point';
import { CardGoneError } from '../domain/customers/errors';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { removeCard, saveCard, saveDoorPointAt } from '../features/customers/book-actions';
import { signOutSession } from './auth-repo';
import {
  deleteCustomerCard,
  getCustomerCard,
  listCustomerCards,
  saveCustomerCard,
  saveDoorPoint,
} from './customers-repo';
import { changeOrderStatus, getOrder, takePhoneOrder } from './orders-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { ownerA, dispatcherA, driverA, ownerB } = SEED_USERS;
const DISPATCHER = { uid: dispatcherA.uid, role: 'dispatcher' } as const;
const DRIVER = { uid: driverA.uid, role: 'driver' } as const;
const CARRIED = SEED_ORDER_IDS.assignedA;
const CARRIED_PHONE = '900000053';
const NEAR = { lat: -12.05, lng: -77.04 };
const DOOR = { lat: -12.0402, lng: -77.0503 };

const FORM = {
  phone: '+51 900 000 061',
  name: ' R. Vecina ',
  addressLine: 'Jr. Ficticio 45',
  reference: '',
  point: NEAR,
};

const phoneCall = (
  change: { saveToBook?: boolean; customerPhone?: string; cardSeen?: boolean } = {},
) =>
  takePhoneOrder({
    distributorId: A.id,
    authorUid: dispatcherA.uid,
    customerName: 'R. Vecina',
    customerPhone: '900000061',
    address: { point: NEAR, line: 'Jr. Ficticio 45', reference: 'Portón verde' },
    lines: [{ productId: 'p00', saleMode: 'refill', quantity: 1 }],
    promotions: [],
    shownTotalCents: 4800,
    ...change,
  });

/** Driver A takes its order to the door (assigned → onTheWay → arrived). */
async function arriveAtTheDoor(): Promise<void> {
  await signInAs(driverA);
  const move = { distributorId: A.id, orderId: CARRIED, actor: DRIVER };
  await changeOrderStatus({ ...move, from: 'assigned', to: 'onTheWay' });
  await changeOrderStatus({ ...move, from: 'onTheWay', to: 'arrived' });
}

const atTheDoor = (change: { phone?: string; point?: typeof DOOR } = {}) => ({
  driverUid: driverA.uid,
  role: 'driver' as const,
  writable: true,
  carried: {
    order: { driverUid: driverA.uid, status: 'arrived' as const, origin: 'phone' as const },
    contactPhone: CARRIED_PHONE,
  },
  phone: CARRIED_PHONE,
  point: DOOR,
  card: { pointAt: null },
  now: new Date(),
  ...change,
});

/** The office saves the card of the carried phone, without a point (the person said yes). */
async function bookTheCarriedPhone(): Promise<void> {
  await signInAs(dispatcherA);
  await saveCard(A.id, DISPATCHER, { ...FORM, phone: CARRIED_PHONE, point: null });
}

const doorPoint = {
  distributorId: A.id,
  driverUid: driverA.uid,
  phone: CARRIED_PHONE,
  point: DOOR,
};

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('the office keeps the book', () => {
  it('saves a card, finds it by the phone as typed, lists it and deletes it', async () => {
    await signInAs(dispatcherA);

    const id = await saveCard(A.id, DISPATCHER, FORM);

    expect(id).toBe('900000061');
    expect(await getCustomerCard(A.id, '900 000 061')).toMatchObject({
      id,
      phone: id,
      name: 'R. Vecina',
      addressLine: 'Jr. Ficticio 45',
      reference: null,
      point: NEAR,
      pointBy: dispatcherA.uid,
      pointAt: expect.any(Date),
      updatedBy: dispatcherA.uid,
      updatedAt: expect.any(Date),
      consentBy: dispatcherA.uid,
      consentAt: expect.any(Date),
      lastOrderAt: expect.any(Date),
    });
    expect((await listCustomerCards(A.id)).map((card) => card.id)).toContain(id);

    await removeCard(A.id, DISPATCHER, { id });
    expect(await getCustomerCard(A.id, id)).toBeNull();
  });

  it('keeps who put the point when an edit leaves it where it was', async () => {
    await signInAs(dispatcherA);
    await saveCard(A.id, DISPATCHER, FORM);

    await signInAs(ownerA);
    await saveCard(A.id, { uid: ownerA.uid, role: 'owner' }, { ...FORM, name: 'R. Vecina Dos' });

    expect(await getCustomerCard(A.id, '900000061')).toMatchObject({
      name: 'R. Vecina Dos',
      pointBy: dispatcherA.uid,
      updatedBy: ownerA.uid,
    });
  });

  it('signs a moved point and removes a cleared one with its signature', async () => {
    await signInAs(dispatcherA);
    await saveCard(A.id, DISPATCHER, FORM);
    await signInAs(ownerA);
    const owner = { uid: ownerA.uid, role: 'owner' } as const;

    await saveCard(A.id, owner, { ...FORM, point: DOOR });
    expect(await getCustomerCard(A.id, '900000061')).toMatchObject({
      point: DOOR,
      pointBy: ownerA.uid,
    });

    await saveCard(A.id, owner, { ...FORM, point: null });
    expect(await getCustomerCard(A.id, '900000061')).toMatchObject({
      point: null,
      pointBy: null,
      pointAt: null,
    });
  });

  // PLAN 4.9, role-walker 2026-12-23: the editor stays open while another person deletes it.
  it('does not bring back a card deleted while it was open to edit', async () => {
    await signInAs(dispatcherA);
    await saveCard(A.id, DISPATCHER, FORM);
    const opened = await getCustomerCard(A.id, '900000061');
    await removeCard(A.id, DISPATCHER, { id: '900000061' });

    const saving = saveCard(A.id, DISPATCHER, { ...FORM, name: 'R. Cambiada' }, opened);

    await expect(saving).rejects.toBeInstanceOf(CardGoneError);
    expect(await getCustomerCard(A.id, '900000061')).toBeNull();
  });

  it('reads nothing for a text that is not a mobile', async () => {
    await signInAs(dispatcherA);
    expect(await getCustomerCard(A.id, '12345')).toBeNull();
  });

  it('refuses the office of B and a driver', async () => {
    await signInAs(dispatcherA);
    await saveCard(A.id, DISPATCHER, FORM);

    await signInAs(ownerB);
    await expect(getCustomerCard(A.id, '900000061')).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(listCustomerCards(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(deleteCustomerCard(A.id, '900000061')).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(listCustomerCards(B.id)).resolves.toEqual([]);

    await signInAs(driverA);
    await expect(saveCard(A.id, DRIVER, FORM)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(
      saveCustomerCard({
        distributorId: A.id,
        authorUid: driverA.uid,
        card: { phone: '900000061', name: 'X', addressLine: null, reference: null, point: null },
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('the card goes with the phone order', () => {
  it('saves who called in the book with the order when asked', async () => {
    await signInAs(dispatcherA);

    const taken = await phoneCall({ saveToBook: true });

    expect(taken.isCardGone).toBe(false);
    expect(await getCustomerCard(A.id, '900000061')).toMatchObject({
      name: 'R. Vecina',
      addressLine: 'Jr. Ficticio 45',
      reference: 'Portón verde',
      point: NEAR,
      updatedBy: dispatcherA.uid,
    });
  });

  // Legal §3b, 2026-12-23: the office saw the card and did not ask again; it was deleted meanwhile.
  it('takes the order but does not bring back a card seen at the lookup and deleted since', async () => {
    await signInAs(dispatcherA);
    await saveCard(A.id, DISPATCHER, FORM);
    await removeCard(A.id, DISPATCHER, { id: '900000061' });

    const taken = await phoneCall({ saveToBook: true, cardSeen: true });

    expect(taken.isCardGone).toBe(true);
    expect(await getOrder(A.id, taken.orderId)).not.toBeNull();
    expect(await getCustomerCard(A.id, '900000061')).toBeNull();
  });

  it('leaves the book alone when not asked', async () => {
    await signInAs(dispatcherA);

    await phoneCall();

    expect(await getCustomerCard(A.id, '900000061')).toBeNull();
  });

  it('keeps the point a driver saved unless the office moved the pin, and renews the last order', async () => {
    await bookTheCarriedPhone();
    const booked = await getCustomerCard(A.id, CARRIED_PHONE);
    await arriveAtTheDoor();
    await saveDoorPoint(doorPoint);
    const call = {
      distributorId: A.id,
      authorUid: dispatcherA.uid,
      customerName: 'S. Bodega',
      customerPhone: CARRIED_PHONE,
      address: { point: NEAR, line: 'Av. Inventada 300', reference: null },
      lines: [{ productId: 'p00', saleMode: 'refill' as const, quantity: 1 }],
      promotions: [],
      shownTotalCents: 4800,
      saveToBook: true,
    };

    await signInAs(dispatcherA);
    await takePhoneOrder(call);
    const kept = await getCustomerCard(A.id, CARRIED_PHONE);
    expect(kept).toMatchObject({ name: 'S. Bodega', point: DOOR, pointBy: driverA.uid });
    expect(kept?.consentAt).toEqual(booked?.consentAt);
    expect(kept?.lastOrderAt?.getTime()).toBeGreaterThan(booked?.lastOrderAt?.getTime() ?? 0);

    await takePhoneOrder({ ...call, pinMoved: true });
    expect(await getCustomerCard(A.id, CARRIED_PHONE)).toMatchObject({
      point: NEAR,
      pointBy: dispatcherA.uid,
    });
  });
});

describe('a driver at the door', () => {
  it('moves the point of a card the office saved, keeping everything else', async () => {
    await bookTheCarriedPhone();
    await arriveAtTheDoor();

    await saveDoorPointAt(A.id, atTheDoor());

    expect(await getCustomerCard(A.id, CARRIED_PHONE)).toMatchObject({
      name: 'R. Vecina',
      point: DOOR,
      pointBy: driverA.uid,
      updatedBy: dispatcherA.uid,
      consentBy: dispatcherA.uid,
    });
  });

  it('creates no card: without one the domain and the repository say noCard', async () => {
    await arriveAtTheDoor();

    await expect(saveDoorPointAt(A.id, { ...atTheDoor(), card: null })).rejects.toEqual(
      new DoorPointError('noCard'),
    );
    await expect(saveDoorPoint(doorPoint)).rejects.toEqual(new DoorPointError('noCard'));
    expect(await getCustomerCard(A.id, CARRIED_PHONE)).toBeNull();
  });

  it('waits 30 s before moving the point again', async () => {
    await bookTheCarriedPhone();
    await arriveAtTheDoor();
    await saveDoorPoint(doorPoint);

    const refusal = await saveDoorPoint(doorPoint).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(DoorPointError);
    expect((refusal as DoorPointError).reason).toBe('tooSoon');
    // It names when the stored point was saved, so the screen counts the wait from it.
    expect((refusal as DoorPointError).lastPointAt).toBeInstanceOf(Date);
  });

  it('is refused by the rules before arriving, and by the domain with another phone', async () => {
    await bookTheCarriedPhone();
    await signInAs(driverA);
    await expect(saveDoorPoint(doorPoint)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(getCustomerCard(A.id, '900000061')).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(saveDoorPointAt(A.id, atTheDoor({ phone: '900000061' }))).rejects.toEqual(
      new DoorPointError('otherPhone'),
    );
  });
});
