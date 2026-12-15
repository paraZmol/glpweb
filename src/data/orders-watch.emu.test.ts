// Review of the driver screens: the live queries of the order in hand and of the pending list,
// against the emulators and through the rules. The seed gives A a pending phone order and an
// assigned one that driver A carries; driver B's shift of B waits for approval.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import type { Order } from '../domain/orders/order';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { signOutSession } from './auth-repo';
import { watchDriverOrders, watchPendingOrders } from './orders-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { driverA, driverB } = SEED_USERS;

/** The office cancelling an order behind the driver's back (past the rules: not under test). */
async function cancelFromTheOffice(orderId: string): Promise<void> {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  try {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), `distributors/${A.id}/orders/${orderId}`), {
        status: 'cancelled',
      }),
    );
  } finally {
    await env.cleanup();
  }
}

/** Resolves once `ready` accepts an answer of the listener; stops it after. */
function waitFor(
  start: (emit: (orders: Order[]) => void, fail: (error: unknown) => void) => () => void,
  ready: (orders: Order[]) => boolean,
): Promise<{ stop: () => void; next: (ok: (orders: Order[]) => boolean) => Promise<Order[]> }> {
  return new Promise((resolve, reject) => {
    let wanted: ((orders: Order[]) => boolean) | null = null;
    let onWanted: ((orders: Order[]) => void) | null = null;
    let isOpen = false;
    const stop = start((orders) => {
      if (!isOpen && ready(orders)) {
        isOpen = true;
        resolve({
          stop: () => stop(),
          next: (ok) =>
            new Promise((again) => {
              wanted = ok;
              onWanted = again;
            }),
        });
      } else if (wanted?.(orders)) onWanted?.(orders);
    }, reject);
  });
}

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('watching what the driver carries', () => {
  it('reports the order in hand and then its disappearance when the office cancels it', async () => {
    await signInAs(driverA);
    const live = await waitFor(
      (emit, fail) => watchDriverOrders(A.id, driverA.uid, emit, fail),
      (orders) => orders.map((order) => order.id).join() === SEED_ORDER_IDS.assignedA,
    );
    const gone = live.next((orders) => orders.length === 0);
    await cancelFromTheOffice(SEED_ORDER_IDS.assignedA);
    expect(await gone).toEqual([]);
    live.stop();
  });
});

describe('watching the pending orders', () => {
  it('follows the list of a driver on an approved shift, order by order', async () => {
    await signInAs(driverA);
    const live = await waitFor(
      (emit, fail) => watchPendingOrders(A.id, emit, fail),
      (orders) => orders.map((order) => order.id).join() === SEED_ORDER_IDS.pendingPhoneA,
    );
    const gone = live.next((orders) => orders.length === 0);
    await cancelFromTheOffice(SEED_ORDER_IDS.pendingPhoneA);
    expect(await gone).toEqual([]);
    live.stop();
  });

  it('is refused to a driver whose shift still waits for approval', async () => {
    await signInAs(driverB);
    await expect(
      waitFor(
        (emit, fail) => watchPendingOrders(B.id, emit, fail),
        () => true,
      ),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
