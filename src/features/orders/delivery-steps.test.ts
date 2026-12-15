import { describe, expect, it } from 'vitest';
import { orderOf } from '../../../tests/support/order-fixtures';
import { driverMove } from './delivery-steps';

const driver = { uid: 'driver-1', role: 'driver' } as const;

describe('driverMove', () => {
  it.each([
    ['assigned', 'onTheWay'],
    ['onTheWay', 'arrived'],
    ['arrived', 'delivered'],
  ] as const)('after %s the driver carrying it goes to %s', (status, move) => {
    expect(driverMove(orderOf({ status, driverUid: driver.uid }), driver)).toBe(move);
  });

  it('has no move on an order that is not its own, a pending one or a finished one', () => {
    expect(driverMove(orderOf({ status: 'onTheWay', driverUid: 'another' }), driver)).toBeNull();
    expect(driverMove(orderOf({ status: 'pending', driverUid: null }), driver)).toBeNull();
    expect(driverMove(orderOf({ status: 'delivered', driverUid: driver.uid }), driver)).toBeNull();
  });
});
