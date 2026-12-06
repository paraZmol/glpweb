import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../../domain/orders/status';
import { orderOf } from '../../../tests/support/order-fixtures';
import { isFollowingOver } from './follow-order';

describe('isFollowingOver (when the customer stops listening to the order)', () => {
  it('keeps following every status the domain does not call final', () => {
    const over = ORDER_STATUSES.filter((status) => isFollowingOver(orderOf({ status })));
    expect(over.sort()).toEqual(['cancelled', 'delivered']);
  });

  it('stops for an order that does not exist', () => {
    expect(isFollowingOver(null)).toBe(true);
  });
});
