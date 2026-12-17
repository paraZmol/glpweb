import type { StatusChange } from '../../data/orders-repo';
import type { OrderHandover } from '../../data/order-handover-repo';
import type { ShiftApproval, ShiftRejection } from '../../data/shifts-repo';
import type { ShiftSettling } from '../../data/shift-settlement-repo';

// TEST ONLY, like e2e-entry.ts (PLAN 4.4, 4.5): the screens of the office and of the driver do
// not exist yet, so a browser test acts for them through this one function on `window`, with the
// session of the page it runs in and the repositories the real screens will use (so the rules and
// the transactions are the real ones). Installed by `src/main.tsx` behind the same build-time
// switch; `scripts/check-dist.mjs` refuses to deploy a folder where its name appears.

/** What a test staff action answers: errors cross the page boundary as plain data. */
export type StaffAnswer =
  { ok: true; value: unknown } | { ok: false; kind: string; reason?: string };

export interface StaffActions {
  give: (handover: OrderHandover) => Promise<StaffAnswer>;
  change: (change: StatusChange) => Promise<StaffAnswer>;
  readOrder: (distributorId: string, orderId: string) => Promise<StaffAnswer>;
  readContact: (distributorId: string, orderId: string) => Promise<StaffAnswer>;
  readHistory: (distributorId: string, orderId: string) => Promise<StaffAnswer>;
  listPending: (distributorId: string) => Promise<StaffAnswer>;
  /** The office lets a shift out (PLAN 5.2): the screen of the office is another branch. */
  approveShift: (approval: ShiftApproval) => Promise<StaffAnswer>;
  rejectShift: (rejection: ShiftRejection) => Promise<StaffAnswer>;
  /** The owner settles a shift (PLAN 5.5): the owner's screen is another branch. */
  settleShift: (settling: ShiftSettling) => Promise<StaffAnswer>;
}

declare global {
  interface Window {
    hornillaE2eStaff?: StaffActions;
  }
}

export function installE2eStaff(): void {
  window.hornillaE2eStaff = {
    give: (handover) =>
      answer(async () => {
        const { giveOrderToDriver } = await import('../../data/order-handover-repo');
        await giveOrderToDriver(handover);
      }),
    change: (change) =>
      answer(async () => {
        const { changeOrderStatus } = await import('../../data/orders-repo');
        await changeOrderStatus(change);
      }),
    readOrder: (d, id) => answer(async () => (await repo()).getOrder(d, id)),
    readContact: (d, id) => answer(async () => (await repo()).getOrderContact(d, id)),
    readHistory: (d, id) => answer(async () => (await repo()).listOrderHistory(d, id)),
    listPending: (d) => answer(async () => (await repo()).listPendingOrders(d)),
    approveShift: (approval) =>
      answer(async () => (await import('../../data/shifts-repo')).approveShift(approval)),
    rejectShift: (rejection) =>
      answer(async () => (await import('../../data/shifts-repo')).rejectShift(rejection)),
    settleShift: (settling) =>
      answer(async () => (await import('../../data/shift-settlement-repo')).settleShift(settling)),
  };
}

const repo = () => import('../../data/orders-repo');

async function answer(run: () => Promise<unknown>): Promise<StaffAnswer> {
  try {
    const value = await run();
    return { ok: true, value: JSON.parse(JSON.stringify(value ?? null)) };
  } catch (error) {
    const [{ OrderAlreadyTakenError, OrderChangedError, OrderTransitionError }, tenancy] =
      await Promise.all([
        import('../../domain/orders/errors'),
        import('../../domain/tenancy/errors'),
      ]);
    if (error instanceof OrderAlreadyTakenError) return { ok: false, kind: 'alreadyTaken' };
    if (error instanceof OrderChangedError) return { ok: false, kind: 'changed' };
    if (error instanceof OrderTransitionError) {
      return { ok: false, kind: 'transition', reason: error.reason };
    }
    if (error instanceof tenancy.PermissionDeniedError) return { ok: false, kind: 'denied' };
    return { ok: false, kind: 'other', reason: String(error) };
  }
}
