// The office and the drivers have no screens yet (PLAN 4.4, 4.5): their side of an order flow is
// done through the repositories the screens will use, in the page of that person (own session,
// the real transactions and rules). The page must belong to a build with `VITE_E2E_SIGN_IN`
// (`src/features/auth/e2e-staff-entry.ts`). EVERYTHING HERE IS INVENTED.
import { expect, type Page } from '@playwright/test';
import type { SeedUser } from '../../seed/data';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { createTestAccount, readDocument, uniqueAutoId, writeDocument } from './emulator-admin';
import { NORTE } from './order-fixtures';
import { signInAs } from './sign-in';

export type OrderStatusName =
  'pending' | 'assigned' | 'onTheWay' | 'arrived' | 'delivered' | 'cancelled';
type Role = 'owner' | 'dispatcher' | 'driver' | 'customer';
interface Who {
  uid: string;
  role: Role;
}

/** What the owner counts when a driver comes back (as `SettlementCount` of the domain). */
export interface SettlementCount {
  returnedFull: Record<string, number>;
  emptiesReceived: Record<string, number>;
  cashReceivedCents: number;
  note: string;
}

/** What a staff action answered: errors arrive as data, never as exceptions. */
export type Answer = { ok: true; value: unknown } | { ok: false; kind: string; reason?: string };

/** The order as the repository reads it (only what the flows check). */
export interface StoredOrder {
  id: string;
  status: OrderStatusName;
  driverUid: string | null;
  shiftId: string | null;
  customerUid: string | null;
}

/** The actions of one person, run in that person's page. */
export function staffActions(page: Page, who: Who, distributorId: string = NORTE.id) {
  const run = async (action: string, ...args: unknown[]): Promise<Answer> => {
    await page.waitForFunction(() => typeof window.hornillaE2eStaff === 'object');
    return page.evaluate(
      async ({ name, params }) => {
        const actions = window.hornillaE2eStaff as unknown as Record<
          string,
          (...a: unknown[]) => Promise<Answer>
        >;
        return (await actions[name]!(...params))!;
      },
      { name: action, params: args },
    );
  };
  const move = (orderId: string, from: OrderStatusName, to: string, extra: object = {}) =>
    run('change', { distributorId, orderId, actor: who, from, to, ...extra });
  return {
    /** A driver takes a pending order for itself. */
    accept: (orderId: string) =>
      run('give', {
        distributorId,
        orderId,
        actor: who,
        from: 'pending',
        driverUid: who.uid,
      }),
    /** The office gives a pending or assigned order to a driver. */
    assign: (
      orderId: string,
      driverUid: string,
      from: 'pending' | 'assigned' = 'pending',
      note?: string,
    ) =>
      run('give', {
        distributorId,
        orderId,
        actor: who,
        from,
        driverUid,
        ...(note ? { note } : {}),
      }),
    start: (orderId: string) => move(orderId, 'assigned', 'onTheWay'),
    arrive: (orderId: string) => move(orderId, 'onTheWay', 'arrived'),
    /**
     * Delivers, paid in exact cash, as if the driver had waited the 30 s after arriving that the
     * rules ask (PLAN 5.4): the arrival of an arrived order is moved back first (anything else is
     * left alone, so a refusal stays the one under test). The wait has its own test.
     */
    deliver: async (orderId: string, totalCents: number) => {
      const stored = await readDocument(`distributors/${distributorId}/orders/${orderId}`);
      if (stored?.status === 'arrived') await backdateArrivalAsAdmin(distributorId, orderId);
      return move(orderId, 'arrived', 'delivered', {
        payment: {
          method: 'cash',
          amountCents: totalCents,
          paidWithCents: totalCents,
          changeCents: 0,
        },
      });
    },
    /** Delivers exactly as the arrival is: no help with the 30 s the rules ask (PLAN 5.4). */
    deliverAsIs: (orderId: string, totalCents: number) =>
      move(orderId, 'arrived', 'delivered', {
        payment: {
          method: 'cash',
          amountCents: totalCents,
          paidWithCents: totalCents,
          changeCents: 0,
        },
      }),
    cancel: (orderId: string, from: OrderStatusName, reason: string, note: string | null = null) =>
      move(orderId, from, 'cancelled', { cancellation: { reason, note } }),
    order: (orderId: string) => run('readOrder', distributorId, orderId),
    contact: (orderId: string) => run('readContact', distributorId, orderId),
    history: (orderId: string) => run('readHistory', distributorId, orderId),
    pending: () => run('listPending', distributorId),
    /** The office lets a shift out with the cylinders it counted (PLAN 5.2). */
    approveShift: (shiftId: string, approvedLoad: Record<string, number>) =>
      run('approveShift', { distributorId, shiftId, actor: who, approvedLoad }),
    rejectShift: (shiftId: string, note: string) =>
      run('rejectShift', { distributorId, shiftId, actor: who, note }),
    /** The owner settles a shift back at the plant with what it counted (PLAN 5.5). */
    settleShift: (shiftId: string, count: SettlementCount) =>
      run('settleShift', { distributorId, shiftId, actor: who, count }),
  };
}

const SHIFT_VEHICLE = {
  vehicleId: 'v00',
  kind: 'motorcycle',
  name: 'Moto roja',
  plate: 'DEM-001',
  capacityCylinders: 3,
};

/** A driver of Norte only this test uses, who never opened a shift. */
export async function createDriverWithoutShift(
  tag: string,
  distributorId = NORTE.id,
): Promise<SeedUser> {
  const account = await createTestAccount(tag);
  const now = new Date();
  await writeDocument(`distributors/${distributorId}/members/${account.uid}`, {
    uid: account.uid,
    distributorId,
    role: 'driver',
    active: true,
    displayName: account.displayName,
    distributorName: NORTE.name,
    createdAt: now,
    updatedAt: now,
  });
  return account;
}

/**
 * A driver of Norte only this test uses, with an approved shift that carries `load` (full
 * cylinders by product slot), so the seeded driver (busy with its own order) stays untouched.
 */
export async function createTestDriver(
  tag: string,
  load: Record<string, number> = { p00: 6 },
  distributorId = NORTE.id,
): Promise<{ account: SeedUser; shiftId: string }> {
  const account = await createDriverWithoutShift(tag, distributorId);
  const now = new Date();
  const stamps = { createdAt: now, updatedAt: now };
  const shiftId = uniqueAutoId('E2eShift');
  await writeDocument(`distributors/${distributorId}/shifts/${shiftId}`, {
    driverUid: account.uid,
    driverName: account.displayName,
    status: 'approved',
    vehicle: SHIFT_VEHICLE,
    helper: null,
    declaredLoad: load,
    approvedLoad: load,
    startOdometerKm: 1000,
    decidedBy: 'central-a',
    decidedAt: now,
    rejectionNote: null,
    currentOrderId: null,
    ...stamps,
  });
  await writeDocument(`distributors/${distributorId}/driverShifts/${account.uid}`, {
    shiftId,
    updatedAt: now,
  });
  return { account, shiftId };
}

/** Signs a test account of Norte's staff in on its own page and waits for the staff hook. */
export async function signInStaff(page: Page, account: SeedUser, landsOn = '/reparto') {
  await signInAs(page, account, landsOn);
  await expect.poll(() => page.evaluate(() => typeof window.hornillaE2eStaff)).toBe('object');
}
