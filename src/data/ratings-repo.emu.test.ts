// PLAN 4.6, user's decision of 2026-12-13: the rating of the driver for the delivery, apart from
// the order, against the emulators. The seed gives A a delivered app order of the customer,
// delivered by driverA, not rated yet.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { OrderNotRatedError } from '../domain/orders/errors';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { listRatedDeliveries } from '../features/orders/ratings';
import { signOutSession } from './auth-repo';
import { getOrder } from './orders-repo';
import { getRating, listLatestRatings, rateDelivery } from './ratings-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { customer, ownerA, dispatcherA, driverA, ownerB } = SEED_USERS;
const DELIVERED = SEED_ORDER_IDS.deliveredA;
const AS_CUSTOMER = { uid: customer.uid, role: 'customer' } as const;

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('the customer', () => {
  it('rates the delivery once, naming its driver, and reads it back', async () => {
    await signInAs(customer);
    expect(await getRating(A.id, DELIVERED)).toBeNull();

    await rateDelivery(A.id, DELIVERED, AS_CUSTOMER, 2);

    expect(await getRating(A.id, DELIVERED)).toMatchObject({
      orderId: DELIVERED,
      customerUid: customer.uid,
      driverUid: driverA.uid,
      score: 2,
    });
    await expect(rateDelivery(A.id, DELIVERED, AS_CUSTOMER, 5)).rejects.toEqual(
      new OrderNotRatedError('alreadyRated'),
    );
  });

  it('leaves the order without a rating', async () => {
    await signInAs(customer);
    await rateDelivery(A.id, DELIVERED, AS_CUSTOMER, 4);

    expect(await getOrder(A.id, DELIVERED)).not.toHaveProperty('rating');
  });

  it('is refused a rating out of range or of an order not delivered', async () => {
    await signInAs(customer);
    await expect(rateDelivery(A.id, DELIVERED, AS_CUSTOMER, 6)).rejects.toEqual(
      new OrderNotRatedError('invalidRating'),
    );
    await expect(rateDelivery(B.id, SEED_ORDER_IDS.pendingB, AS_CUSTOMER, 5)).rejects.toEqual(
      new OrderNotRatedError('notDelivered'),
    );
  });
});

describe('who reads it', () => {
  async function rated() {
    await signInAs(customer);
    await rateDelivery(A.id, DELIVERED, AS_CUSTOMER, 1);
    await signOutSession();
  }

  it('lets the owner and the dispatcher read it and list it, with the driver name', async () => {
    await rated();
    for (const member of [ownerA, dispatcherA]) {
      await signInAs(member);
      expect(await getRating(A.id, DELIVERED)).toMatchObject({ score: 1 });
      expect(await listLatestRatings(A.id, member.uid)).toHaveLength(1);
      const [first] = await listRatedDeliveries(A.id, member.uid);
      expect(first).toMatchObject({ driverName: driverA.displayName });
      await signOutSession();
    }
  });

  it('never lets the driver read it, nor learn whether it exists', async () => {
    await signInAs(driverA);
    await expect(getRating(A.id, DELIVERED)).rejects.toBeInstanceOf(PermissionDeniedError);
    await signOutSession();
    await rated();
    await signInAs(driverA);
    await expect(getRating(A.id, DELIVERED)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(listLatestRatings(A.id, driverA.uid)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('refuses the owner of another distributor', async () => {
    await rated();
    await signInAs(ownerB);
    await expect(getRating(A.id, DELIVERED)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(listLatestRatings(A.id, ownerB.uid)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
