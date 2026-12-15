// PLAN 4.5: what decides whether a driver can take an order, from its shift (glp-domain §1, §2).
import { describe, expect, it } from 'vitest';
import { transitionRefusal } from '../orders/guards';
import { line } from '../orders/test-fixtures';
import { driverReadiness, isCarrying } from './readiness';
import { isShiftOpen, isShiftOut, SHIFT_STATUSES, takesOrders } from './status';
import { shift } from './test-fixtures';

const DRIVER = 'driver-1';
const base = { driverUid: DRIVER, shift: shift(), currentOrder: null, deliveredLines: [] };

describe('driverReadiness', () => {
  it('gives the approved shift, free, with what its delivery counter leaves (PLAN 5.4)', () => {
    expect(
      driverReadiness({
        ...base,
        shift: shift({ soldLoad: { p00: 2 } }),
        deliveredLines: [{ productId: 'p00', quantity: 5 }],
      }),
    ).toEqual({
      shiftId: 'shift-1',
      shiftApproved: true,
      hasOrderWithDriver: false,
      fullByProduct: { p00: 4, p01: 2 },
    });
  });

  it('counts the delivered lines of a shift older than its delivery counter', () => {
    expect(
      driverReadiness({
        ...base,
        shift: shift({ soldLoad: null }),
        deliveredLines: [{ productId: 'p00', quantity: 2 }],
      }).fullByProduct,
    ).toEqual({ p00: 4, p01: 2 });
  });

  it.each(['requested', 'paused', 'closing', 'rejected', 'closed'] as const)(
    'has no shift to take orders while it is %s',
    (status) => {
      expect(driverReadiness({ ...base, shift: shift({ status }) })).toMatchObject({
        shiftId: null,
        shiftApproved: false,
        fullByProduct: {},
      });
    },
  );

  it("does not take another driver's shift, nor none", () => {
    expect(
      driverReadiness({ ...base, shift: shift({ driverUid: 'driver-2' }) }).shiftApproved,
    ).toBe(false);
    expect(driverReadiness({ ...base, shift: null }).shiftId).toBeNull();
  });

  it.each([
    ['assigned', true],
    ['onTheWay', true],
    ['arrived', true],
    ['delivered', false],
    ['cancelled', false],
    ['pending', false],
  ] as const)('is busy while its last order is %s: %s', (status, busy) => {
    const currentOrder = { driverUid: DRIVER, status };
    expect(driverReadiness({ ...base, currentOrder }).hasOrderWithDriver).toBe(busy);
  });

  it('is free once its last order went to another driver', () => {
    expect(isCarrying(DRIVER, { driverUid: 'driver-2', status: 'assigned' })).toBe(false);
  });

  it('lets the order guards refuse an order it cannot carry whole', () => {
    const readiness = driverReadiness({ ...base, shift: shift({ soldLoad: { p01: 2 } }) });
    const refusal = transitionRefusal({
      order: {
        status: 'pending',
        customerUid: 'customer-1',
        driverUid: null,
        totalCents: 5200,
        lines: [line({ productId: 'p01', quantity: 1 })],
      },
      to: 'assigned',
      actor: { uid: DRIVER, role: 'driver' },
      writable: true,
      assignee: { uid: DRIVER, readiness },
    });
    expect(refusal).toBe('notEnoughStock');
  });
});

describe('statuses', () => {
  it('only an approved shift takes orders; requested, approved, paused and closing are open', () => {
    expect(SHIFT_STATUSES.filter(takesOrders)).toEqual(['approved']);
    expect(SHIFT_STATUSES.filter(isShiftOpen)).toEqual([
      'requested',
      'approved',
      'paused',
      'closing',
    ]);
  });

  it('approved and paused are out with the load (PLAN 5.3, 5.5)', () => {
    expect(SHIFT_STATUSES.filter(isShiftOut)).toEqual(['approved', 'paused']);
  });
});
