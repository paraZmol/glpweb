// The two single-document listeners of the live follow-up (user 2026-12-06), against the
// emulators and through the rules: the driver's own waiting shift and the customer's own order.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, updateDoc } from 'firebase/firestore';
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
import type { Order } from '../domain/orders/order';
import type { Shift } from '../domain/shifts/shift';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { signOutSession } from './auth-repo';
import { watchOrder } from './orders-repo';
import { watchShift } from './shifts-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { customer, driverA, driverB } = SEED_USERS;

/** A change made behind the screens' back, past the rules (which are not under test here). */
async function changeBehindTheirBack(path: string, patch: Record<string, unknown>) {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  try {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), path), patch),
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

describe("watching the driver's own shift while it waits", () => {
  it('reports the approval without being asked, and nothing after it is stopped', async () => {
    await signInAs(driverB);
    const seen: (Shift | null)[] = [];
    const stop = watchShift(
      B.id,
      SEED_SHIFT_IDS.requestedB,
      (shift) => seen.push(shift),
      () => {},
    );
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('requested'), { timeout: 15_000 });

    await changeBehindTheirBack(`distributors/${B.id}/shifts/${SEED_SHIFT_IDS.requestedB}`, {
      status: 'approved',
    });
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('approved'), { timeout: 15_000 });

    stop();
    const heard = seen.length;
    await changeBehindTheirBack(`distributors/${B.id}/shifts/${SEED_SHIFT_IDS.requestedB}`, {
      status: 'paused',
    });
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(seen).toHaveLength(heard);
  });

  it('is refused for the shift of another distributor', async () => {
    await signInAs(driverA);
    const failure = await new Promise<unknown>((resolve) =>
      watchShift(B.id, SEED_SHIFT_IDS.requestedB, () => {}, resolve),
    );
    expect(failure).toBeInstanceOf(PermissionDeniedError);
  });
});

describe("watching the driver's own shift while it is out (2026-12-16)", () => {
  it('reports a pause and a resume by the office without being asked', async () => {
    await signInAs(driverA);
    const path = `distributors/${A.id}/shifts/${SEED_SHIFT_IDS.approvedA}`;
    const seen: (Shift | null)[] = [];
    const stop = watchShift(
      A.id,
      SEED_SHIFT_IDS.approvedA,
      (shift) => seen.push(shift),
      () => {},
    );
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('approved'), { timeout: 15_000 });

    await changeBehindTheirBack(path, { status: 'paused' });
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('paused'), { timeout: 15_000 });
    await changeBehindTheirBack(path, { status: 'approved' });
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('approved'), { timeout: 15_000 });
    stop();
  });
});

describe("watching the customer's own order", () => {
  it('reports each change of the order and nothing after it is stopped', async () => {
    await signInAs(customer);
    const seen: (Order | null)[] = [];
    const stop = watchOrder(
      B.id,
      SEED_ORDER_IDS.pendingB,
      (order) => seen.push(order),
      () => {},
    );
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('pending'), { timeout: 15_000 });

    await changeBehindTheirBack(`distributors/${B.id}/orders/${SEED_ORDER_IDS.pendingB}`, {
      status: 'cancelled',
    });
    await vi.waitFor(() => expect(seen.at(-1)?.status).toBe('cancelled'), { timeout: 15_000 });

    stop();
    const heard = seen.length;
    await changeBehindTheirBack(`distributors/${B.id}/orders/${SEED_ORDER_IDS.pendingB}`, {
      status: 'delivered',
    });
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(seen).toHaveLength(heard);
  });

  it("is refused for an order that is somebody else's", async () => {
    await signInAs(customer);
    const failure = await new Promise<unknown>((resolve) =>
      watchOrder(A.id, SEED_ORDER_IDS.pendingPhoneA, () => {}, resolve),
    );
    expect(failure).toBeInstanceOf(PermissionDeniedError);
  });
});
