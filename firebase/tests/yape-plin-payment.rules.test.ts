// PLAN §11 2026-12-16 (anti-theft): a delivery is paid with Yape or Plin only when the
// distributor has a Yape/Plin number in its public profile; without one, only cash. Same rule as
// paymentMethodAllowed in src/domain/orders/payment.ts. Every refusal starts from a state where
// the same delivery with a number passes.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { createEnv, SEEDED_YAPE_PLIN_PHONE, seedWorld, verified, WORLD } from './helpers';
import {
  logEntry,
  moveOrder,
  orderId,
  seedCatalog,
  seedDrivers,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const TOTAL = 10400;
const YAPE = { method: 'yape', amountCents: TOTAL };
const PLIN = { method: 'plin', amountCents: TOTAL };
const CASH = { method: 'cash', amountCents: TOTAL, paidWithCents: 20000, changeCents: 9600 };
const ORDER = orderId('yapeplin');

beforeAll(async () => {
  env = await createEnv('yape-plin-payment');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedDrivers(env);
  await seedOrder(env, ORDER, storedOrder('arrived'));
});

/** Sets the Yape/Plin number of `d` with the rules off: a value, null, or `undefined` to drop it. */
async function setNumber(d: string, value: string | null | undefined): Promise<void> {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), `distributors/${d}`), {
      yapePlinPhone: value === undefined ? deleteField() : value,
    }),
  );
}

/** driver-a marks the arrived order of A delivered, with its log entry and its shift's count. */
function deliver(payment: Record<string, unknown>, uid = 'driver-a'): Promise<void> {
  return moveOrder(verified(env, uid), {
    id: ORDER,
    patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment },
    entry: logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: uid,
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
  });
}

describe('Yape and Plin need the distributor number', () => {
  it.each([
    ['Yape', YAPE],
    ['Plin', PLIN],
  ])('takes %s when the profile has a Yape/Plin number', async (_case, payment) => {
    await assertSucceeds(deliver(payment));
  });

  it.each([
    ['Yape, no field', YAPE, undefined],
    ['Plin, no field', PLIN, undefined],
    ['Yape, null', YAPE, null],
    ['Plin, null', PLIN, null],
    // Written before the profile rule checked it, or with the rules off: not a mobile number.
    ['Yape, an empty number', YAPE, ''],
    ['Plin, a number that is not a mobile', PLIN, '012345678'],
  ])('refuses %s', async (_case, payment, value) => {
    await setNumber(A, value);
    await assertFails(deliver(payment));
  });

  it('takes cash with a number', async () => {
    await assertSucceeds(deliver(CASH));
  });

  it('takes cash without a number', async () => {
    await setNumber(A, undefined);
    await assertSucceeds(deliver(CASH));
  });

  it('takes Yape again once the number is back', async () => {
    await setNumber(A, null);
    await assertFails(deliver(YAPE));
    await setNumber(A, SEEDED_YAPE_PLIN_PHONE);
    await assertSucceeds(deliver(YAPE));
  });
});

describe('each distributor its own number', () => {
  it('the number of B does not open Yape in A', async () => {
    await setNumber(A, undefined);
    await assertFails(deliver(YAPE));
  });

  it('B without a number does not close Yape in A', async () => {
    await setNumber(B, undefined);
    await assertSucceeds(deliver(YAPE));
  });

  it('a driver of B, with its number, cannot deliver the order of A', async () => {
    await assertFails(deliver(YAPE, 'driver-b'));
    await assertSucceeds(deliver(YAPE));
  });
});
