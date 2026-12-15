// PLAN 4.4 (user, 2026-12-05): blocking an account at a distributor, against the emulators. The
// seed gives A a delivered app order of the customer (where the office decides) and B the
// customer's live order.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { CustomerBlockError } from '../domain/customers/blocking';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import {
  blockOrderCustomer,
  listBlockedAccounts,
  unblockAccount,
} from '../features/customers/block-actions';
import { signOutSession } from './auth-repo';
import {
  blockCustomer,
  getCustomerBlock,
  isCustomerBlocked,
  listBlockedCustomers,
  unblockCustomer,
} from './blocked-customers-repo';
import { type AppOrderRequest, placeAppOrder } from './orders-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { customer, ownerA, dispatcherA, driverA, ownerB } = SEED_USERS;
const FROM_ORDER = { id: SEED_ORDER_IDS.deliveredA, customerUid: customer.uid };
const PHONE_ORDER = { id: SEED_ORDER_IDS.pendingPhoneA, customerUid: null };
const OWNER = { uid: ownerA.uid, role: 'owner' } as const;
const DISPATCHER = { uid: dispatcherA.uid, role: 'dispatcher' } as const;

const appOrder = (distributorId: string): AppOrderRequest => ({
  distributorId,
  customerUid: customer.uid,
  customerName: customer.displayName,
  customerPhone: customer.phone,
  address: { point: { lat: -12.05, lng: -77.04 }, line: 'Calle Ejemplo 123', reference: null },
  lines: [{ productId: 'p00', saleMode: 'refill', quantity: 1 }],
  promotions: [],
  shownTotalCents: 4800,
});

const blockAsOwner = (reasonText = '') =>
  blockOrderCustomer({ distributorId: A.id, order: FROM_ORDER, actor: OWNER, reasonText });

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('blocking an account', () => {
  it('stops its app orders there until the block is lifted', async () => {
    await signInAs(ownerA);
    await blockAsOwner('  Tres pedidos que nunca se recibieron  ');

    expect(await getCustomerBlock(A.id, customer.uid)).toMatchObject({
      customerUid: customer.uid,
      orderId: FROM_ORDER.id,
      blockedBy: ownerA.uid,
      blockedAt: expect.any(Date),
      reason: 'Tres pedidos que nunca se recibieron',
    });
    expect(await isCustomerBlocked(A.id, customer.uid)).toBe(true);

    await signInAs(customer);
    await expect(placeAppOrder(appOrder(A.id))).rejects.toBeInstanceOf(PermissionDeniedError);

    await signInAs(dispatcherA);
    await unblockAccount(A.id, customer.uid, DISPATCHER, true);
    expect(await isCustomerBlocked(A.id, customer.uid)).toBe(false);

    await signInAs(customer);
    await expect(placeAppOrder(appOrder(A.id))).resolves.toEqual(expect.any(String));
  });

  it('keeps the first reason when the account is blocked twice', async () => {
    await signInAs(dispatcherA);
    await blockOrderCustomer({
      distributorId: A.id,
      order: FROM_ORDER,
      actor: DISPATCHER,
      reasonText: 'Primero',
    });
    await blockOrderCustomer({
      distributorId: A.id,
      order: FROM_ORDER,
      actor: DISPATCHER,
      reasonText: 'Segundo',
    });

    expect(await listBlockedCustomers(A.id)).toEqual([
      expect.objectContaining({ customerUid: customer.uid, reason: 'Primero' }),
    ]);
  });

  it('lists the blocked accounts with the name of the order they were blocked from', async () => {
    await signInAs(ownerA);
    await blockAsOwner();

    expect(await listBlockedAccounts(A.id)).toEqual([
      {
        block: expect.objectContaining({ customerUid: customer.uid, reason: null }),
        contact: expect.objectContaining({ customerName: expect.any(String) }),
      },
    ]);
    expect(await listBlockedAccounts(B.id).catch((error: unknown) => error)).toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('refuses before writing: a phone order, a driver, a reason past the cap', async () => {
    await signInAs(ownerA);
    const refusal = (reason: string) => new CustomerBlockError(reason as never);

    await expect(
      blockOrderCustomer({ distributorId: A.id, order: PHONE_ORDER, actor: OWNER, reasonText: '' }),
    ).rejects.toEqual(refusal('noAccount'));
    await expect(
      blockOrderCustomer({
        distributorId: A.id,
        order: FROM_ORDER,
        actor: { uid: driverA.uid, role: 'driver' },
        reasonText: '',
      }),
    ).rejects.toEqual(refusal('notAllowed'));
    await expect(blockAsOwner('a'.repeat(201))).rejects.toEqual(refusal('invalidReason'));
    await expect(unblockAccount(A.id, customer.uid, OWNER, false)).rejects.toEqual(
      refusal('readOnly'),
    );
    expect(await isCustomerBlocked(A.id, customer.uid)).toBe(false);
  });

  it('is refused by the rules to whoever skips the domain', async () => {
    const block = (distributorId: string, blockedBy: string) =>
      blockCustomer({
        distributorId,
        customerUid: customer.uid,
        orderId: FROM_ORDER.id,
        blockedBy,
        reason: null,
      });

    await signInAs(driverA);
    await expect(block(A.id, driverA.uid)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(listBlockedCustomers(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);

    await signInAs(ownerB);
    await expect(block(A.id, ownerB.uid)).rejects.toBeInstanceOf(PermissionDeniedError);
    // In B the order it names is not there: an account is blocked only where it ordered.
    await expect(block(B.id, ownerB.uid)).rejects.toBeInstanceOf(PermissionDeniedError);

    await signInAs(ownerA);
    await blockAsOwner();

    await signInAs(customer);
    await expect(getCustomerBlock(A.id, customer.uid)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(unblockCustomer(A.id, customer.uid)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
