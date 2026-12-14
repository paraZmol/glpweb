// PLAN 4.6 and §11 2026-12-13, glp-domain §6.9: the rating of the driver for the delivery, apart
// from the order; only its customer, only delivered, only once, 1 to 5; never read by a driver.
import { describe, expect, it } from 'vitest';
import type { OrderStatus } from './status';
import { ORDER_STATUSES } from './status';
import { isValidScore, newRating, ratingRefusal, readsRating } from './rating';

const CUSTOMER = { uid: 'customer-1', role: 'customer' } as const;
const delivered = {
  status: 'delivered' as const,
  customerUid: CUSTOMER.uid,
  driverUid: 'driver-1',
};

describe('ratingRefusal', () => {
  it.each([[1], [3], [5]])('lets its customer rate a delivered order %i', (stars) => {
    expect(ratingRefusal(delivered, false, CUSTOMER, stars)).toBeNull();
  });

  it.each(ORDER_STATUSES.filter((s): s is Exclude<OrderStatus, 'delivered'> => s !== 'delivered'))(
    'refuses rating a %s order',
    (status) => {
      expect(ratingRefusal({ ...delivered, status }, false, CUSTOMER, 5)).toBe('notDelivered');
    },
  );

  it('refuses a second rating (§6.9)', () => {
    expect(ratingRefusal(delivered, true, CUSTOMER, 5)).toBe('alreadyRated');
  });

  it('refuses a delivered order without a driver', () => {
    expect(ratingRefusal({ ...delivered, driverUid: null }, false, CUSTOMER, 5)).toBe('noDriver');
  });

  it.each([
    ['another customer', { uid: 'customer-2', role: 'customer' }],
    ['the driver', { uid: 'driver-1', role: 'driver' }],
    ['the owner', { uid: 'owner-1', role: 'owner' }],
    ['staff using the customer uid', { uid: CUSTOMER.uid, role: 'dispatcher' }],
  ] as const)('refuses %s', (_case, actor) => {
    expect(ratingRefusal(delivered, false, actor, 5)).toBe('notAllowed');
  });

  it('refuses a driver rating its own delivery of an order it placed as a customer', () => {
    expect(ratingRefusal({ ...delivered, driverUid: CUSTOMER.uid }, false, CUSTOMER, 5)).toBe(
      'notAllowed',
    );
  });

  it('refuses a phone order without a customer account', () => {
    expect(ratingRefusal({ ...delivered, customerUid: null }, false, CUSTOMER, 5)).toBe(
      'notAllowed',
    );
  });

  it.each([[0], [6], [4.5], [-1], [Number.NaN]])('refuses %d stars', (stars) => {
    expect(ratingRefusal(delivered, false, CUSTOMER, stars)).toBe('invalidRating');
    expect(isValidScore(stars)).toBe(false);
  });
});

describe('newRating', () => {
  it("names the order's customer and driver", () => {
    expect(newRating(delivered, 4)).toEqual({
      customerUid: CUSTOMER.uid,
      driverUid: 'driver-1',
      score: 4,
    });
  });

  it('refuses an order without customer or driver', () => {
    expect(() => newRating({ ...delivered, customerUid: null }, 4)).toThrow();
    expect(() => newRating({ ...delivered, driverUid: null }, 4)).toThrow();
  });
});

describe('readsRating (user, 2026-12-13)', () => {
  const rating = { customerUid: CUSTOMER.uid, driverUid: 'driver-1' };

  it.each([
    ['the customer who gave it', CUSTOMER],
    ['the owner', { uid: 'owner-1', role: 'owner' }],
    ['the dispatcher', { uid: 'dispatcher-1', role: 'dispatcher' }],
  ] as const)('lets %s read it', (_case, actor) => {
    expect(readsRating(rating, actor)).toBe(true);
  });

  it.each([
    ['the driver it is about', { uid: 'driver-1', role: 'driver' }],
    ['who delivered it, now the dispatcher', { uid: 'driver-1', role: 'dispatcher' }],
    ['who delivered it, now the owner', { uid: 'driver-1', role: 'owner' }],
    ['another driver', { uid: 'driver-2', role: 'driver' }],
    ['another customer', { uid: 'customer-2', role: 'customer' }],
  ] as const)('never lets %s read it', (_case, actor) => {
    expect(readsRating(rating, actor)).toBe(false);
  });
});
