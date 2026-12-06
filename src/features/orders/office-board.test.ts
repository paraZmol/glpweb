import { describe, expect, it } from 'vitest';
import { line } from '../../domain/orders/test-fixtures';
import type { Order } from '../../domain/orders/order';
import {
  ageMinutes,
  describeWait,
  formatAge,
  groupByStatus,
  isLate,
  shortOrderId,
} from './office-board';

const NOW = new Date('2026-12-05T15:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

function order(change: Partial<Order> = {}): Order {
  return {
    id: 'AbCdEfGhIjKlMnOpQrSt',
    status: 'pending',
    origin: 'phone',
    customerUid: null,
    zone: { lat: -12.04, lng: -77.04 },
    lines: [line()],
    currency: 'PEN',
    totalCents: 5200,
    outsideCoverage: false,
    promisedMinutes: 25,
    driverUid: null,
    shiftId: null,
    createdBy: 'office-1',
    createdAt: minutesAgo(10),
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    rating: null,
    ...change,
  };
}

describe('the board of the central', () => {
  it('groups the orders in progress in the order the work goes, oldest first', () => {
    const groups = groupByStatus([
      order({ id: 'new', createdAt: minutesAgo(2) }),
      order({ id: 'old', createdAt: minutesAgo(30) }),
      order({ id: 'out', status: 'onTheWay' }),
    ]);

    expect(groups.map((group) => group.status)).toEqual([
      'pending',
      'assigned',
      'onTheWay',
      'arrived',
    ]);
    expect(groups[0]?.orders.map((o) => o.id)).toEqual(['old', 'new']);
    expect(groups[1]?.orders).toEqual([]);
    expect(groups[2]?.orders.map((o) => o.id)).toEqual(['out']);
  });

  it('measures the age in whole minutes and never below zero', () => {
    expect(ageMinutes(order({ createdAt: minutesAgo(12.9) }), NOW)).toBe(12);
    expect(ageMinutes(order({ createdAt: new Date(NOW.getTime() + 5000) }), NOW)).toBe(0);
  });

  it('writes the age with hours once it passes the hour, and "más de 1 día" after a day', () => {
    expect(formatAge(7)).toBe('7 min');
    expect(formatAge(65)).toBe('1 h 05 min');
    expect(formatAge(60 * 24 - 1)).toBe('23 h 59 min');
    expect(formatAge(60 * 24 * 3 + 60 * 4 + 7)).toBe('más de 1 día');
  });

  it('calls an order late only after the minutes it promised', () => {
    expect(isLate(order({ createdAt: minutesAgo(25) }), NOW)).toBe(false);
    expect(isLate(order({ createdAt: minutesAgo(26) }), NOW)).toBe(true);
  });

  it('names an order by the tail of its id', () => {
    expect(shortOrderId('AbCdEfGhIjKlMnOpQrSt')).toBe('#QRST');
  });
});

describe('describeWait', () => {
  it('says the wait and the promise the same way everywhere', () => {
    expect(describeWait(0, 7)).toBe('Lleva 0 min · prometido 7 min');
    expect(describeWait(60 * 30, 9)).toBe('Lleva más de 1 día · prometido 9 min');
  });
});
