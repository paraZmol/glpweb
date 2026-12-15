import { describe, expect, it } from 'vitest';
import type { Order } from '../../domain/orders/order';
import { line } from '../../domain/orders/test-fixtures';
import { shift } from '../../domain/shifts/test-fixtures';
import { driverOptions, isAvailable, loadCovers, unavailableReason } from './dispatch-drivers';

const carried = { driverUid: 'busy', status: 'onTheWay' } as Order;
const delivered = { driverUid: 'busy', status: 'delivered' } as Order;

describe('drivers the central can give an order to', () => {
  const shifts = [
    shift({ id: 's-busy', driverUid: 'busy', driverName: 'B', currentOrderId: 'o1' }),
    shift({ id: 's-free', driverUid: 'free', driverName: 'F' }),
    shift({ id: 's-wait', driverUid: 'wait', status: 'requested' }),
    shift({ id: 's-paused', driverUid: 'paused', status: 'paused' }),
  ];

  it('lists only approved shifts, free drivers first', () => {
    const options = driverOptions(shifts, [{ ...carried, id: 'o1' }]);

    expect(options.map((o) => o.driverUid)).toEqual(['free', 'busy']);
    expect(options[0]?.carrying).toBeNull();
    expect(options[1]?.carrying).toBe('o1');
  });

  it('frees a driver whose last order is over or no longer listed', () => {
    expect(driverOptions(shifts, [{ ...delivered, id: 'o1' }])[1]?.carrying).toBeNull();
    expect(driverOptions(shifts, []).every((o) => o.carrying === null)).toBe(true);
  });

  it('adds up the approved load and names the vehicle', () => {
    const [first] = driverOptions([shift({ approvedLoad: { p00: 4, p01: 2 } })], []);

    expect(first).toMatchObject({ loadCylinders: 6, vehicleName: 'Camión 1' });
  });

  it('says who could not carry the order that is being given', () => {
    const small = shift({ driverUid: 'small', approvedLoad: { p00: 1 } });
    const [option] = driverOptions([small], [], { lines: [line({ quantity: 2 })] });

    expect(option?.covers).toBe(false);
    expect(driverOptions([small], [])[0]?.covers).toBe(true);
  });

  it('checks the load against the whole order, product by product', () => {
    const own = shift({ approvedLoad: { p00: 2 } });

    expect(loadCovers(own, { lines: [line({ quantity: 2 })] })).toBe(true);
    expect(loadCovers(own, { lines: [line({ quantity: 3 })] })).toBe(false);
    expect(loadCovers(own, { lines: [line({ productId: 'p01' })] })).toBe(false);
  });

  it('puts the ones that can take the order first, then the busy, then the ones without load', () => {
    const mixed = [
      shift({ id: 's1', driverUid: 'short', approvedLoad: { p00: 1 } }),
      shift({ id: 's2', driverUid: 'busy', currentOrderId: 'o1', approvedLoad: { p00: 5 } }),
      shift({ id: 's3', driverUid: 'free', approvedLoad: { p00: 5 } }),
    ];
    const options = driverOptions(mixed, [{ ...carried, id: 'o1' }], {
      lines: [line({ quantity: 2 })],
    });

    expect(options.map((o) => o.driverUid)).toEqual(['free', 'busy', 'short']);
    expect(options.map(isAvailable)).toEqual([true, false, false]);
    expect(unavailableReason(options[0]!)).toBeNull();
    expect(unavailableReason(options[1]!)).toMatch(/otro pedido/);
    expect(unavailableReason(options[2]!)).toMatch(/no alcanza/);
  });
});
