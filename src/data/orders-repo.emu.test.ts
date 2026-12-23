// PLAN 4.3 and 4.5: orders against the emulators, through the rules. The seed gives A a
// delivered app order of the customer, a pending phone order and an assigned one (its driver
// has it, on its approved shift: p00 6, p01 2, p03 2), and B the customer's live pending order
// and a driver whose shift waits for approval.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import {
  SEED_DISTRIBUTORS,
  SEED_ORDER_IDS,
  SEED_SHIFT_IDS,
  SEED_USERS,
} from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { backdateArrivalAsAdmin } from '../../tests/support/emulator';
import { zoneOf } from '../domain/orders/contact';
import { promisedMinutesFor } from '../domain/orders/creation';
import {
  OrderAlreadyTakenError,
  OrderChangedError,
  OrderNotCreatedError,
  OrderTransitionError,
  PricesChangedError,
} from '../domain/orders/errors';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { signOutSession } from './auth-repo';
import {
  type AppOrderRequest,
  carriesAnOrder,
  changeOrderStatus,
  getOrder,
  getOrderContact,
  listAliveOrders,
  listCustomerOrderContacts,
  listCustomerOrders,
  listDriverOrders,
  listOrderContacts,
  listOrderHistory,
  listPendingOrders,
  placeAppOrder,
  reserveOrderId,
  takePhoneOrder,
  watchAliveOrders,
} from './orders-repo';
import { giveOrderToDriver } from './order-handover-repo';
import { db } from './firebase';
import { paths } from './paths';
import { listPromotions, listPublicPromotions, switchOffPromotion } from './promotions-repo';
import { approveShift, getShift } from './shifts-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { customer, ownerA, dispatcherA, driverA, ownerB, driverB } = SEED_USERS;
const AS_CUSTOMER = { uid: customer.uid, role: 'customer' } as const;
const AS_DRIVER = { uid: driverA.uid, role: 'driver' } as const;
const AS_OWNER = { uid: ownerA.uid, role: 'owner' } as const;
const AS_OWNER_B = { uid: ownerB.uid, role: 'owner' } as const;
const AS_DRIVER_B = { uid: driverB.uid, role: 'driver' } as const;
const NEAR = { lat: -12.05, lng: -77.04 };

const appOrder = (change: Partial<AppOrderRequest> = {}): AppOrderRequest => ({
  distributorId: A.id,
  customerUid: customer.uid,
  customerName: customer.displayName,
  customerPhone: customer.phone,
  address: { point: NEAR, line: 'Calle Ejemplo 123', reference: 'Portón azul' },
  lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2 }],
  promotions: [],
  shownTotalCents: 9600,
  ...change,
});

/** Closes ordering from the app as scripts/set-orders-open.mjs would, past the rules. */
async function closeOrders(): Promise<void> {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  try {
    await env.withSecurityRulesDisabled((context) =>
      setDoc(doc(context.firestore(), 'platform/launch'), { ordersOpen: false }),
    );
  } finally {
    await env.cleanup();
  }
}

/** Removes the Yape/Plin number of A's profile, past the rules (an owner's edit sends it to review). */
async function dropYapePlinNumber(): Promise<void> {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  try {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), paths.distributor(A.id)), {
        yapePlinPhone: deleteField(),
      }),
    );
  } finally {
    await env.cleanup();
  }
}

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('the seed', () => {
  it('promises the time the domain gives for each seeded order', () => {
    for (const distributor of [A, B]) {
      for (const order of distributor.orders ?? []) {
        expect(order.promisedMinutes, order.id).toBe(
          promisedMinutesFor(distributor.plant, order.point),
        );
      }
    }
  });
});

describe('a customer ordering from the app', () => {
  it('places an order at list price, with its log, once the previous one was delivered', async () => {
    await signInAs(customer);

    const id = await placeAppOrder(appOrder());

    const order = await getOrder(A.id, id);
    expect(order).toMatchObject({
      status: 'pending',
      origin: 'app',
      customerUid: customer.uid,
      totalCents: 9600,
      outsideCoverage: false,
      promisedMinutes: promisedMinutesFor(A.plant, NEAR),
      zone: zoneOf(NEAR),
      lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2, unitPriceCents: 4800 }],
    });
    expect(order).not.toHaveProperty('customerName');
    expect(order).not.toHaveProperty('address');
    expect(await getOrderContact(A.id, id)).toMatchObject({
      orderId: id,
      customerUid: customer.uid,
      customerName: customer.displayName,
      customerPhone: customer.phone,
      address: { point: NEAR, line: 'Calle Ejemplo 123', reference: 'Portón azul' },
    });
    const contacts = await listCustomerOrderContacts(A.id, customer.uid);
    expect(contacts.map((contact) => contact.orderId)).toEqual([id, SEED_ORDER_IDS.deliveredA]);
    expect(await listOrderHistory(A.id, id)).toMatchObject([
      { from: null, to: 'pending', byUid: customer.uid, byRole: 'customer' },
    ]);
    const mine = await listCustomerOrders(A.id, customer.uid);
    expect(mine.map((o) => o.id)).toEqual([id, SEED_ORDER_IDS.deliveredA]);
  });

  it('is refused while the platform has not opened orders (PLAN §11, 2026-12-05)', async () => {
    await closeOrders();
    await signInAs(customer);

    await expect(placeAppOrder(appOrder())).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('refuses a second live order, and takes it after cancelling the first', async () => {
    await signInAs(customer);
    // B sells its 10 kg refill at S/ 49.50.
    const inB = appOrder({ distributorId: B.id, shownTotalCents: 9900 });

    await expect(placeAppOrder(inB)).rejects.toEqual(new OrderNotCreatedError('aliveOrderExists'));

    await changeOrderStatus({
      distributorId: B.id,
      orderId: SEED_ORDER_IDS.pendingB,
      actor: AS_CUSTOMER,
      from: 'pending',
      to: 'cancelled',
      cancellation: { reason: 'customerRequest', note: null },
    });
    await expect(placeAppOrder(inB)).resolves.toEqual(expect.any(String));
  });

  // The seed's o00 takes S/ 10 off the refill of p03 (S/ 190.00), at most 2 per order.
  it('takes a live promotion: the price it gives is frozen and the promotion counts it', async () => {
    await signInAs(customer);
    const promotions = await listPublicPromotions(A.id, new Date());
    const lines = [{ productId: 'p03', saleMode: 'refill' as const, quantity: 3 }];

    const id = await placeAppOrder(appOrder({ lines, promotions, shownTotalCents: 55_000 }));

    expect(await getOrder(A.id, id)).toMatchObject({
      totalCents: 55_000,
      lines: [
        {
          productId: 'p03',
          quantity: 2,
          unitPriceCents: 18_000,
          discountCents: 2000,
          promotionTitle: 'S/ 10 menos',
        },
        {
          productId: 'p03',
          quantity: 1,
          unitPriceCents: 19_000,
          discountCents: 0,
          promotionTitle: null,
        },
      ],
    });
    expect(await listPublicPromotions(A.id, new Date())).toMatchObject([
      { id: 'o00', soldUnits: 2 },
    ]);
  });

  // User 2026-12-13: ordering and cancelling does not use up an offer.
  it('cancelling its order gives the units back to the promotion', async () => {
    await signInAs(customer);
    const promotions = await listPublicPromotions(A.id, new Date());
    const lines = [{ productId: 'p03', saleMode: 'refill' as const, quantity: 2 }];
    const id = await placeAppOrder(appOrder({ lines, promotions, shownTotalCents: 36_000 }));

    await changeOrderStatus({
      distributorId: A.id,
      orderId: id,
      actor: AS_CUSTOMER,
      from: 'pending',
      to: 'cancelled',
      cancellation: { reason: 'customerRequest', note: null },
    });

    expect(await getOrder(A.id, id)).toMatchObject({ status: 'cancelled' });
    expect(await listPublicPromotions(A.id, new Date())).toMatchObject([
      { id: 'o00', soldUnits: 0 },
    ]);
  });

  it('cancels when the promotion was switched off meanwhile, giving nothing back', async () => {
    await signInAs(customer);
    const promotions = await listPublicPromotions(A.id, new Date());
    const lines = [{ productId: 'p03', saleMode: 'refill' as const, quantity: 1 }];
    const id = await placeAppOrder(appOrder({ lines, promotions, shownTotalCents: 18_000 }));
    await signInAs(ownerA);
    await switchOffPromotion(A.id, 'o00', ownerA.uid);
    await signInAs(customer);

    await changeOrderStatus({
      distributorId: A.id,
      orderId: id,
      actor: AS_CUSTOMER,
      from: 'pending',
      to: 'cancelled',
      cancellation: { reason: 'customerRequest', note: null },
    });

    expect(await getOrder(A.id, id)).toMatchObject({ status: 'cancelled' });
    await signInAs(ownerA);
    expect((await listPromotions(A.id)).find((p) => p.id === 'o00')).toMatchObject({
      soldUnits: 1,
      active: false,
    });
  });

  it('refuses a total the person did not see: the promotion was switched off meanwhile', async () => {
    await signInAs(customer);
    const seen = await listPublicPromotions(A.id, new Date());
    await signInAs(ownerA);
    await switchOffPromotion(A.id, 'o00', ownerA.uid);
    await signInAs(customer);
    const lines = [{ productId: 'p03', saleMode: 'refill' as const, quantity: 1 }];

    await expect(
      placeAppOrder(appOrder({ lines, promotions: seen, shownTotalCents: 18_000 })),
    ).rejects.toEqual(new PricesChangedError(18_000, 19_000));
    await expect(
      placeAppOrder(appOrder({ lines, promotions: seen, shownTotalCents: 19_000 })),
    ).resolves.toEqual(expect.any(String));
  });

  it('refuses an address outside the circle and too many cylinders', async () => {
    await signInAs(customer);

    await expect(
      placeAppOrder(
        appOrder({
          address: { point: { lat: -12.3, lng: -77.04 }, line: 'Lejos', reference: null },
        }),
      ),
    ).rejects.toEqual(new OrderNotCreatedError('outOfCoverage'));
    await expect(
      placeAppOrder(appOrder({ lines: [{ productId: 'p00', saleMode: 'refill', quantity: 4 }] })),
    ).rejects.toEqual(new OrderNotCreatedError('tooManyCylinders'));
  });
});

describe('the office', () => {
  it('takes a phone order outside the circle, flagged as such, above the customer cap', async () => {
    await signInAs(dispatcherA);

    const { orderId: id } = await takePhoneOrder({
      distributorId: A.id,
      authorUid: dispatcherA.uid,
      customerName: 'T. Restaurante',
      customerPhone: '900000054',
      address: { point: { lat: -12.3, lng: -77.04 }, line: 'Km 30', reference: null },
      lines: [{ productId: 'p00', saleMode: 'refill', quantity: 12 }],
      promotions: [],
      shownTotalCents: 12 * 4800,
    });

    expect(await getOrder(A.id, id)).toMatchObject({
      origin: 'phone',
      customerUid: null,
      outsideCoverage: true,
      totalCents: 12 * 4800,
    });
    expect(await listOrderHistory(A.id, id)).toMatchObject([{ byRole: 'dispatcher' }]);
  });

  it('registers a retried phone order once when the form sends the id it reserved', async () => {
    await signInAs(dispatcherA);
    const call = {
      orderId: reserveOrderId(A.id),
      distributorId: A.id,
      authorUid: dispatcherA.uid,
      customerName: 'T. Reintento',
      customerPhone: '900000055',
      address: { point: NEAR, line: 'Calle 2', reference: null },
      lines: [{ productId: 'p00', saleMode: 'refill' as const, quantity: 1 }],
      promotions: [],
      shownTotalCents: 4800,
    };

    const { orderId: first } = await takePhoneOrder(call);
    const { orderId: retry } = await takePhoneOrder(call);

    expect(retry).toBe(first);
    expect(first).toBe(call.orderId);
    expect(await listOrderHistory(A.id, first)).toHaveLength(1);
  });

  it('takes a phone order with the promotion in force, as the customer would get it', async () => {
    await signInAs(dispatcherA);

    const { orderId: id } = await takePhoneOrder({
      distributorId: A.id,
      authorUid: dispatcherA.uid,
      customerName: 'T. Cliente',
      customerPhone: '900000055',
      address: { point: NEAR, line: 'Calle Ejemplo 123', reference: null },
      lines: [{ productId: 'p03', saleMode: 'refill', quantity: 2 }],
      promotions: await listPromotions(A.id),
      shownTotalCents: 36_000,
    });

    expect(await getOrder(A.id, id)).toMatchObject({
      totalCents: 36_000,
      lines: [{ quantity: 2, unitPriceCents: 18_000, promotionId: 'o00' }],
    });

    // Cancelling it, even with nobody on it yet, gives the promotion its units back.
    await changeOrderStatus({
      distributorId: A.id,
      orderId: id,
      actor: { uid: dispatcherA.uid, role: 'dispatcher' },
      from: 'pending',
      to: 'cancelled',
      cancellation: { reason: 'duplicate', note: null },
    });
    const promotion = await getDoc(doc(db, paths.promotion(A.id, 'o00')));
    expect(promotion.data()).toMatchObject({ soldUnits: 0, lastCancelledOrderId: id });
  });

  // User 2026-12-13: the promotions did not load; the call is taken at list price, as shown.
  it('takes a phone order at list price when the form could not read the promotions', async () => {
    await signInAs(dispatcherA);

    const { orderId: id } = await takePhoneOrder({
      distributorId: A.id,
      authorUid: dispatcherA.uid,
      customerName: 'T. Cliente',
      customerPhone: '900000055',
      address: { point: NEAR, line: 'Calle Ejemplo 123', reference: null },
      lines: [{ productId: 'p03', saleMode: 'refill', quantity: 2 }],
      promotions: [],
      shownTotalCents: 38_000,
    });

    expect(await getOrder(A.id, id)).toMatchObject({
      totalCents: 38_000,
      lines: [{ quantity: 2, unitPriceCents: 19_000, promotionId: null, promotionTitle: null }],
    });
  });

  it('refuses a phone order from the driver', async () => {
    await signInAs(driverA);

    await expect(
      takePhoneOrder({
        distributorId: A.id,
        authorUid: driverA.uid,
        customerName: 'T. Restaurante',
        customerPhone: '900000054',
        address: { point: NEAR, line: 'Calle 1', reference: null },
        lines: [{ productId: 'p00', saleMode: 'refill', quantity: 1 }],
        promotions: [],
        shownTotalCents: 4800,
      }),
    ).rejects.toEqual(new OrderNotCreatedError('notAllowed'));
  });

  it('sees the live board and who carries what', async () => {
    await signInAs(ownerA);

    const alive = await listAliveOrders(A.id);

    expect(alive.map((order) => order.id).sort()).toEqual([
      SEED_ORDER_IDS.pendingPhoneA,
      SEED_ORDER_IDS.assignedA,
    ]);
    expect(await carriesAnOrder(A.id, driverA.uid)).toBe(true);
    const contacts = await listOrderContacts(
      A.id,
      alive.map((order) => order.id),
    );
    expect(contacts.map((contact) => contact.orderId).sort()).toEqual(
      alive.map((order) => order.id).sort(),
    );
    expect(contacts.find((c) => c.orderId === SEED_ORDER_IDS.pendingPhoneA)).toMatchObject({
      customerUid: null,
    });
  });

  it('assigns, takes the driver off with a note, and the log keeps who had it', async () => {
    await signInAs(ownerA);
    const id = SEED_ORDER_IDS.pendingPhoneA;
    await freeDriverA();

    await giveOrderToDriver({
      distributorId: A.id,
      orderId: id,
      actor: AS_OWNER,
      from: 'pending',
      driverUid: driverA.uid,
    });
    expect(await getOrder(A.id, id)).toMatchObject({ shiftId: SEED_SHIFT_IDS.approvedA });
    expect(await getShift(A.id, SEED_SHIFT_IDS.approvedA)).toMatchObject({ currentOrderId: id });
    await changeOrderStatus({
      distributorId: A.id,
      orderId: id,
      actor: AS_OWNER,
      from: 'assigned',
      to: 'pending',
      note: 'Se quedó sin moto',
    });

    expect(await getOrder(A.id, id)).toMatchObject({
      status: 'pending',
      driverUid: null,
      shiftId: null,
      assignedAt: null,
    });
    const log = await listOrderHistory(A.id, id);
    expect(log.slice(1)).toMatchObject([
      { from: 'pending', to: 'assigned', driverUid: driverA.uid, previousDriverUid: null },
      {
        from: 'assigned',
        to: 'pending',
        driverUid: null,
        previousDriverUid: driverA.uid,
        note: 'Se quedó sin moto',
      },
    ]);
  });

  // PLAN §11, 2026-11-28: the note never reaches the order, which its driver still reads.
  it('cancels with a note that goes only to the log, out of reach of its driver', async () => {
    const note = 'Su vecina recibió otro balón';
    const id = SEED_ORDER_IDS.assignedA;
    await signInAs(ownerA);
    await changeOrderStatus({
      distributorId: A.id,
      orderId: id,
      actor: AS_OWNER,
      from: 'assigned',
      to: 'cancelled',
      cancellation: { reason: 'other', note },
    });

    expect((await listOrderHistory(A.id, id)).at(-1)).toMatchObject({ reason: 'other', note });
    await signOutSession();
    await signInAs(driverA);
    // The document as stored, not what the converter keeps of it.
    const stored = await getDoc(doc(db, paths.order(A.id, id)));
    expect(stored.data()?.cancellation).toEqual({ reason: 'other' });
    expect((await getOrder(A.id, id))?.cancellation).toEqual({ reason: 'other' });
    await expect(listOrderHistory(A.id, id)).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('refuses a change judged on a status the order no longer has', async () => {
    await signInAs(ownerA);
    const order = { distributorId: A.id, orderId: SEED_ORDER_IDS.assignedA, actor: AS_OWNER };

    await expect(
      giveOrderToDriver({ ...order, from: 'pending', driverUid: driverA.uid }),
    ).rejects.toEqual(new OrderAlreadyTakenError());
    await expect(
      changeOrderStatus({
        ...order,
        from: 'onTheWay',
        to: 'cancelled',
        cancellation: { reason: 'duplicate', note: null },
      }),
    ).rejects.toEqual(new OrderChangedError());
  });

  // PLAN 4.5: closes open risk 4 of 4.3 — assigning needs the driver's approved shift.
  it('assigns only to a driver whose shift was approved, and the plant stock pays for it', async () => {
    await signInAs(ownerB);
    const assign = () =>
      giveOrderToDriver({
        distributorId: B.id,
        orderId: SEED_ORDER_IDS.pendingB,
        actor: AS_OWNER_B,
        from: 'pending',
        driverUid: driverB.uid,
      });

    await expect(assign()).rejects.toEqual(new OrderTransitionError('driverNotOnShift'));
    await approveShift({
      distributorId: B.id,
      shiftId: SEED_SHIFT_IDS.requestedB,
      actor: AS_OWNER_B,
      approvedLoad: { p00: 3 },
    });
    await assign();

    expect(await getOrder(B.id, SEED_ORDER_IDS.pendingB)).toMatchObject({
      status: 'assigned',
      driverUid: driverB.uid,
      shiftId: SEED_SHIFT_IDS.requestedB,
    });
  });

  it('refuses a driver who still carries its order, and one without the cylinders', async () => {
    await signInAs(ownerA);
    const give = (orderId: string) =>
      giveOrderToDriver({
        distributorId: A.id,
        orderId,
        actor: AS_OWNER,
        from: 'pending',
        driverUid: driverA.uid,
      });

    await expect(give(SEED_ORDER_IDS.pendingPhoneA)).rejects.toEqual(
      new OrderTransitionError('driverBusy'),
    );
    await freeDriverA();
    const { orderId: tooMuch } = await takePhoneOrder({
      distributorId: A.id,
      authorUid: ownerA.uid,
      customerName: 'T. Restaurante',
      customerPhone: '900000054',
      address: { point: NEAR, line: 'Calle 1', reference: null },
      // The shift took 2 of p01 out of the plant.
      lines: [{ productId: 'p01', saleMode: 'refill', quantity: 3 }],
      promotions: [],
      shownTotalCents: 3 * 5200,
    });
    await expect(give(tooMuch)).rejects.toEqual(new OrderTransitionError('notEnoughStock'));
  });

  it('cannot read the orders of another distributor', async () => {
    await signInAs(ownerB);

    await expect(listAliveOrders(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(getOrder(A.id, SEED_ORDER_IDS.assignedA)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});

/** The office cancels the order the driver of A carries, so it is free. */
async function freeDriverA(): Promise<void> {
  await changeOrderStatus({
    distributorId: A.id,
    orderId: SEED_ORDER_IDS.assignedA,
    actor: AS_OWNER,
    from: 'assigned',
    to: 'cancelled',
    cancellation: { reason: 'duplicate', note: null },
  });
}

describe('the driver accepting (PLAN 4.5)', () => {
  const accept = (
    orderId: string,
    as: { uid: string; role: 'driver' } = AS_DRIVER,
    d: string = A.id,
  ) =>
    giveOrderToDriver({ distributorId: d, orderId, actor: as, from: 'pending', driverUid: as.uid });
  const deliverItsOrder = async () => {
    for (const [from, to] of [
      ['assigned', 'onTheWay'],
      ['onTheWay', 'arrived'],
    ] as const) {
      await changeOrderStatus({
        distributorId: A.id,
        orderId: SEED_ORDER_IDS.assignedA,
        actor: AS_DRIVER,
        from,
        to,
      });
    }
    await backdateArrivalAsAdmin(A.id, SEED_ORDER_IDS.assignedA);
    await changeOrderStatus({
      distributorId: A.id,
      orderId: SEED_ORDER_IDS.assignedA,
      actor: AS_DRIVER,
      from: 'arrived',
      to: 'delivered',
      payment: { method: 'yape', amountCents: 19000 },
    });
  };

  it('sees the pending orders, and takes one once it delivered the one it carried', async () => {
    await signInAs(driverA);
    expect((await listPendingOrders(A.id)).map((order) => order.id)).toEqual([
      SEED_ORDER_IDS.pendingPhoneA,
    ]);
    // Before accepting: products, zone and time; who it is for, not yet (user, 2026-11-22).
    await expect(getOrderContact(A.id, SEED_ORDER_IDS.pendingPhoneA)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(listOrderHistory(A.id, SEED_ORDER_IDS.pendingPhoneA)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );

    await expect(accept(SEED_ORDER_IDS.pendingPhoneA)).rejects.toEqual(
      new OrderTransitionError('driverBusy'),
    );
    await deliverItsOrder();
    await accept(SEED_ORDER_IDS.pendingPhoneA);

    expect(await getOrder(A.id, SEED_ORDER_IDS.pendingPhoneA)).toMatchObject({
      status: 'assigned',
      driverUid: driverA.uid,
      shiftId: SEED_SHIFT_IDS.approvedA,
    });
    expect(await listOrderHistory(A.id, SEED_ORDER_IDS.pendingPhoneA)).toMatchObject([
      { to: 'pending' },
      { from: 'pending', to: 'assigned', byUid: driverA.uid, byRole: 'driver' },
    ]);
    expect(await getOrderContact(A.id, SEED_ORDER_IDS.pendingPhoneA)).toMatchObject({
      customerUid: null,
    });
    // The one it delivered: the order stays in its history, who it was for does not.
    expect(await getOrder(A.id, SEED_ORDER_IDS.assignedA)).toMatchObject({ status: 'delivered' });
    await expect(getOrderContact(A.id, SEED_ORDER_IDS.assignedA)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    expect(await listPendingOrders(A.id)).toEqual([]);
  });

  it('is told when another took the order first', async () => {
    await signInAs(ownerA);
    await freeDriverA();
    const id = SEED_ORDER_IDS.pendingPhoneA;
    await giveOrderToDriver({
      distributorId: A.id,
      orderId: id,
      actor: AS_OWNER,
      from: 'pending',
      driverUid: driverA.uid,
    });

    await signInAs(driverA);
    await expect(accept(id)).rejects.toEqual(new OrderAlreadyTakenError());
  });

  it('cannot see nor take pending orders while its shift waits for approval', async () => {
    await signInAs(driverB);

    await expect(listPendingOrders(B.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(accept(SEED_ORDER_IDS.pendingB, AS_DRIVER_B, B.id)).rejects.toEqual(
      new OrderTransitionError('driverNotOnShift'),
    );
  });

  it('cannot take an order of another distributor', async () => {
    await signInAs(driverA);

    await expect(accept(SEED_ORDER_IDS.pendingB, AS_DRIVER, B.id)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});

describe('the driver', () => {
  const step = (
    from: 'assigned' | 'onTheWay' | 'arrived',
    to: 'onTheWay' | 'arrived' | 'delivered',
    extra = {},
  ) =>
    changeOrderStatus({
      distributorId: A.id,
      orderId: SEED_ORDER_IDS.assignedA,
      actor: AS_DRIVER,
      from,
      to,
      ...extra,
    });

  it('takes its order to the door and delivers it with the cash and the change', async () => {
    await signInAs(driverA);
    expect((await listDriverOrders(A.id, driverA.uid)).map((order) => order.id)).toEqual([
      SEED_ORDER_IDS.assignedA,
    ]);
    expect(await getOrderContact(A.id, SEED_ORDER_IDS.assignedA)).toMatchObject({
      customerName: expect.any(String),
    });

    await step('assigned', 'onTheWay');
    await step('onTheWay', 'arrived');
    await backdateArrivalAsAdmin(A.id, SEED_ORDER_IDS.assignedA);
    await step('arrived', 'delivered', {
      payment: { method: 'cash', amountCents: 19000, paidWithCents: 20000, changeCents: 1000 },
    });

    expect(await getOrder(A.id, SEED_ORDER_IDS.assignedA)).toMatchObject({
      status: 'delivered',
      payment: { method: 'cash', changeCents: 1000 },
    });
    await expect(getOrderContact(A.id, SEED_ORDER_IDS.assignedA)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await signInAs(ownerA);
    expect((await listOrderHistory(A.id, SEED_ORDER_IDS.assignedA)).map((e) => e.to)).toEqual([
      'pending',
      'assigned',
      'onTheWay',
      'arrived',
      'delivered',
    ]);
  });

  // PLAN 5.4 (user 2026-12-15): 30 s at the door, and the units counted in its shift.
  it('waits 30 s after arriving, then counts the units in its shift', async () => {
    const payment = { method: 'yape', amountCents: 19000 } as const;
    await signInAs(driverA);
    await step('assigned', 'onTheWay');
    await step('onTheWay', 'arrived');

    await expect(step('arrived', 'delivered', { payment })).rejects.toEqual(
      new OrderTransitionError('tooSoon'),
    );
    await backdateArrivalAsAdmin(A.id, SEED_ORDER_IDS.assignedA);
    await step('arrived', 'delivered', { payment });

    expect(await getShift(A.id, SEED_SHIFT_IDS.approvedA)).toMatchObject({
      soldLoad: { p00: 2, p03: 1 },
      lastDeliveredOrderId: SEED_ORDER_IDS.assignedA,
    });
  });

  it('cannot deliver without the payment, nor cancel', async () => {
    await signInAs(driverA);
    await step('assigned', 'onTheWay');
    await step('onTheWay', 'arrived');
    await backdateArrivalAsAdmin(A.id, SEED_ORDER_IDS.assignedA);

    await expect(step('arrived', 'delivered')).rejects.toEqual(
      new OrderTransitionError('paymentRequired'),
    );
    await expect(
      changeOrderStatus({
        distributorId: A.id,
        orderId: SEED_ORDER_IDS.assignedA,
        actor: AS_DRIVER,
        from: 'arrived',
        to: 'cancelled',
        cancellation: { reason: 'customerUnreachable', note: null },
      }),
    ).rejects.toEqual(new OrderTransitionError('notAllowed'));
  });

  // PLAN §11 2026-12-16 (anti-theft): no Yape/Plin without the distributor's own number.
  it('refuses Yape and Plin when the distributor has no Yape/Plin number, and takes cash', async () => {
    await dropYapePlinNumber();
    await signInAs(driverA);
    await step('assigned', 'onTheWay');
    await step('onTheWay', 'arrived');
    await backdateArrivalAsAdmin(A.id, SEED_ORDER_IDS.assignedA);

    for (const method of ['yape', 'plin'] as const) {
      await expect(
        step('arrived', 'delivered', { payment: { method, amountCents: 19000 } }),
      ).rejects.toEqual(new OrderTransitionError('noYapePlin'));
    }
    await step('arrived', 'delivered', {
      payment: { method: 'cash', amountCents: 19000, paidWithCents: 19000, changeCents: 0 },
    });
    expect(await getOrder(A.id, SEED_ORDER_IDS.assignedA)).toMatchObject({ status: 'delivered' });
  });
});

describe('the live board of the office', () => {
  const phoneOrder = (name: string) =>
    takePhoneOrder({
      distributorId: A.id,
      authorUid: ownerA.uid,
      customerName: name,
      customerPhone: '900000054',
      address: { point: NEAR, line: 'Calle 1', reference: null },
      lines: [{ productId: 'p00', saleMode: 'refill', quantity: 1 }],
      promotions: [],
      shownTotalCents: 4800,
    });

  /** Resolves with the next list that satisfies `isWanted`. */
  function waitFor(
    watch: (onChange: (orders: { id: string }[]) => void) => () => void,
    isWanted: (ids: string[]) => boolean,
  ): Promise<{ ids: string[]; stop: () => void }> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the list never arrived')), 15_000);
      const stop = watch((orders) => {
        const ids = orders.map((order) => order.id);
        if (isWanted(ids)) {
          clearTimeout(timer);
          resolve({ ids, stop });
        }
      });
    });
  }

  it('reports the orders in progress and the one that arrives, until it is stopped', async () => {
    await signInAs(ownerA);
    const seen: string[][] = [];
    const first = await waitFor(
      (onChange) =>
        watchAliveOrders(
          A.id,
          (orders) => {
            seen.push(orders.map((order) => order.id));
            onChange(orders);
          },
          () => {},
        ),
      (ids) => ids.length === 2,
    );
    expect(first.ids.sort()).toEqual(
      [SEED_ORDER_IDS.pendingPhoneA, SEED_ORDER_IDS.assignedA].sort(),
    );

    const { orderId: created } = await phoneOrder('T. Nuevo');
    await vi.waitFor(() => expect(seen.at(-1)).toContain(created), { timeout: 15_000 });

    first.stop();
    const before = seen.length;
    await phoneOrder('T. Otro');
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(seen).toHaveLength(before);
  });

  it('tells a failure once and does not read what the account may not', async () => {
    await signInAs(ownerB);
    const error = await new Promise<unknown>((resolve) => {
      watchAliveOrders(A.id, () => {}, resolve);
    });

    expect(error).toBeInstanceOf(PermissionDeniedError);
  });
});
