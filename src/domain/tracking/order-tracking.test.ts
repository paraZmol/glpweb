// PLAN 6.1 (§11 2026-12-16): the tracking key is born when the driver sets out with an app order.
import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../orders/status';
import { startsTracking } from './order-tracking';

describe('startsTracking', () => {
  it('only setting an app order out creates its tracking key', () => {
    const app = { customerUid: 'customer' };
    expect(ORDER_STATUSES.filter((to) => startsTracking(to, app))).toEqual(['onTheWay']);
  });

  it('never for a phone order: it has no customer to follow it', () => {
    expect(startsTracking('onTheWay', { customerUid: null })).toBe(false);
  });
});
