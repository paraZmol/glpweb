// PLAN 10.2b-a — "Download my data" against the emulators, through the rules: each role gets
// its own data and nothing of anybody else's. The seed gives the customer a delivered order in A
// and its live order in B; A's founder adjusted the plant stock; A's driver is out on a shift.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../../tests/seed/data';
import { seedEmulators } from '../../../tests/seed/seed';
import { signInAs } from '../../../tests/support/emulated-session';
import { copySeededOrder, deleteOrderContact } from '../../../tests/support/order-copies';
import { signOutSession } from '../../data/auth-repo';
import { blockCustomer } from '../../data/blocked-customers-repo';
import { prepareMyDataFile } from './download-my-data';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { customer, ownerA, dispatcherA, driverA, ownerB } = SEED_USERS;
const NOW = new Date('2026-12-29T15:00:00Z');

type Exported = Record<string, unknown> & {
  orders: { path: string; contact: unknown; history: unknown[]; customerUid: unknown }[];
  memberships: { path: string }[];
  foundedDistributors: { distributorId: string; privateSettings: unknown }[];
  shifts: { path: string; driverUid: unknown }[];
  stockAdjustments: { authorUid: unknown }[];
  liveOrders: { path: string }[];
  driverShiftPointers: { path: string }[];
};

async function exportAs(person: (typeof SEED_USERS)[keyof typeof SEED_USERS]) {
  const session = await signInAs(person);
  const file = await prepareMyDataFile(session.uid, NOW);
  return { uid: session.uid, file, data: JSON.parse(file.content) as Exported };
}

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

/** More than the 20 ids the rules evaluate in one query by id (my-orders-group.rules.test.ts). */
const MANY_ORDERS = 21;

describe('the customer with many orders in one distributor', () => {
  it('downloads 21 orders more in one distributor, each with its contact', async () => {
    const extra = await copySeededOrder(MANY_ORDERS, NOW);

    const { data } = await exportAs(customer);

    const inA = data.orders.filter((order) => order.path.startsWith(`distributors/${A.id}/`));
    expect(inA).toHaveLength(extra.length + 1);
    expect(inA.every((order) => order.contact !== null)).toBe(true);
  });

  it('leaves out only the contact an order lost, and downloads the rest', async () => {
    const [lost] = await copySeededOrder(2, NOW);
    await deleteOrderContact(A.id, lost ?? '');

    const { data } = await exportAs(customer);

    const byId = new Map(data.orders.map((order) => [order.path.split('/').at(-1), order]));
    expect(byId.get(lost)?.contact).toBeNull();
    expect(byId.get(SEED_ORDER_IDS.deliveredA)?.contact).not.toBeNull();
  });
});

describe('the customer', () => {
  it('gets its orders in every distributor, each with its contact and its log', async () => {
    const { uid, data } = await exportAs(customer);

    const ids = data.orders.map((order) => order.path.split('/').at(-1)).sort();
    expect(ids).toEqual([SEED_ORDER_IDS.deliveredA, SEED_ORDER_IDS.pendingB].sort());
    expect(data.orders.every((order) => order.customerUid === uid)).toBe(true);
    expect(data.orders.every((order) => order.contact !== null)).toBe(true);
    expect(data.orders.every((order) => order.history.length > 0)).toBe(true);
    expect(data.liveOrders.map((live) => live.path)).toContain(
      `distributors/${B.id}/liveOrders/${uid}`,
    );
  });

  it('gets its sign-in account, profile and acceptances, and no staff data', async () => {
    const { uid, data } = await exportAs(customer);

    expect(data).toMatchObject({
      uid,
      signInAccount: { uid, email: customer.email, providers: ['google.com'] },
      isPlatformAdmin: false,
      memberships: [],
      shifts: [],
      shiftSettlements: [],
      stockAdjustments: [],
      foundedDistributors: [],
      notices: [],
    });
    expect(data.profile).toMatchObject({ displayName: customer.displayName });
    expect((data.legalAcceptances as unknown[]).length).toBeGreaterThan(0);
  });

  it('never carries a block a distributor made on the account (provisional decision)', async () => {
    await signInAs(ownerA);
    await blockCustomer({
      distributorId: A.id,
      customerUid: customer.uid,
      orderId: SEED_ORDER_IDS.deliveredA,
      blockedBy: ownerA.uid,
      reason: 'Motivo de prueba',
    });
    await signOutSession();

    const { file } = await exportAs(customer);

    expect(file.content).not.toContain('blockedCustomers');
    expect(file.content).not.toContain('Motivo de prueba');
  });

  it('names the file by the day in Peru', async () => {
    const { file } = await exportAs(customer);

    expect(file.fileName).toBe('hornilla-mis-datos-2026-12-29.json');
  });
});

describe('the staff', () => {
  it('gives the founder its distributor, private settings and its own stock adjustments', async () => {
    const { uid, data } = await exportAs(ownerA);

    expect(data.foundedDistributors.map((founded) => founded.distributorId)).toEqual([A.id]);
    expect(data.foundedDistributors[0]?.privateSettings).not.toBeNull();
    expect(data.memberships.map((member) => member.path)).toContain(
      `distributors/${A.id}/members/${uid}`,
    );
    expect(data.stockAdjustments.length).toBeGreaterThan(0);
    expect(data.stockAdjustments.every((movement) => movement.authorUid === uid)).toBe(true);
    expect(data.orders).toEqual([]);
  });

  it('gives a driver its own shifts and pointer, and no stock', async () => {
    const { uid, data } = await exportAs(driverA);

    expect(data.shifts.length).toBeGreaterThan(0);
    expect(data.shifts.every((shift) => shift.driverUid === uid)).toBe(true);
    expect(data.shifts.every((shift) => !('currentOrderId' in shift))).toBe(true);
    expect(data.driverShiftPointers.map((pointer) => pointer.path)).toEqual([
      `distributors/${A.id}/driverShifts/${uid}`,
    ]);
    expect(data.stockAdjustments).toEqual([]);
  });

  it('lets a dispatcher download without reading any driver’s shifts', async () => {
    const { data } = await exportAs(dispatcherA);

    expect(data.shifts).toEqual([]);
    expect(data.foundedDistributors).toEqual([]);
  });

  it('keeps the owner of another distributor to its own', async () => {
    const { file } = await exportAs(ownerB);

    expect(file.content).not.toContain(A.id);
    expect(file.content).not.toContain(customer.uid);
  });
});
