import { describe, expect, it } from 'vitest';
import type { OrderLogEntry } from '../../domain/orders/history';
import { describeLogEntry } from './office-copy';

const AT = new Date('2026-12-05T15:00:00Z');
const names = new Map([
  ['d1', 'C. Repartidor'],
  ['d2', 'D. Repartidor'],
]);

function entry(change: Partial<OrderLogEntry>): OrderLogEntry {
  return {
    from: 'pending',
    to: 'assigned',
    at: AT,
    byUid: 'o',
    byRole: 'dispatcher',
    driverUid: null,
    previousDriverUid: null,
    reason: null,
    note: null,
    ...change,
  };
}

describe('the log of an order in words', () => {
  it('says who got the order, and who lost it when it is reassigned', () => {
    expect(describeLogEntry(entry({ driverUid: 'd1' }), names)).toBe('Asignado a C. Repartidor');
    expect(describeLogEntry(entry({ driverUid: 'd2', previousDriverUid: 'd1' }), names)).toBe(
      'Pasó de C. Repartidor a D. Repartidor',
    );
  });

  it('says the reason of a cancellation and what happens when a driver is taken off', () => {
    expect(describeLogEntry(entry({ to: 'cancelled', reason: 'outOfStock' }), names)).toBe(
      'Cancelado. Sin stock',
    );
    expect(describeLogEntry(entry({ to: 'pending', previousDriverUid: 'd1' }), names)).toBe(
      'Se retiró a C. Repartidor',
    );
  });

  it('names the creation and the plain changes, and does not fail on an unknown driver', () => {
    expect(describeLogEntry(entry({ from: null, to: 'pending' }), names)).toBe('Pedido registrado');
    expect(describeLogEntry(entry({ from: 'assigned', to: 'onTheWay' }), names)).toBe('En camino');
    expect(describeLogEntry(entry({ driverUid: 'zz' }), names)).toBe('Asignado a otra persona');
  });
});
