// PLAN 8.1, §11 2026-12-16: the operation of a day without money — orders by status and origin,
// cancellations by reason, cylinders delivered, delivery times and punctuality, by driver.
import { describe, expect, it } from 'vitest';
import { line } from '../orders/test-fixtures';
import { WAIT_BANDS } from './delivery-stats';
import { mergeOperation, summarizeOperation } from './operations';
import { DAY, delivered, order } from './test-fixtures';

const DAY_ORDERS = [
  delivered(20),
  delivered(45, 'driver-1', { lines: [line({ quantity: 2 }), line({ saleMode: 'full' })] }),
  delivered(30, 'driver-2', { origin: 'phone', customerUid: null }),
  order({ status: 'cancelled', cancellation: { reason: 'noEmptyCylinder' } }),
  order({ status: 'cancelled', cancellation: { reason: 'noEmptyCylinder' } }),
  order({ status: 'assigned', driverUid: 'driver-2' }),
];

describe('summarizeOperation', () => {
  const day = summarizeOperation(DAY, DAY_ORDERS);

  it('counts every order of the day by status and origin', () => {
    expect(day.orders).toBe(6);
    expect(day.byStatus).toEqual({
      pending: 0,
      assigned: 1,
      onTheWay: 0,
      arrived: 0,
      delivered: 3,
      cancelled: 2,
    });
    expect(day.byOrigin).toEqual({ app: 5, phone: 1 });
  });

  it('counts the cancellations by reason, every reason present', () => {
    expect(day.cancelled.noEmptyCylinder).toBe(2);
    expect(day.cancelled.other).toBe(0);
  });

  it('counts only delivered cylinders, by how they were sold', () => {
    expect(day.refillUnits).toBe(4);
    expect(day.fullUnits).toBe(1);
  });

  it('keeps each driver its deliveries, units, punctuality and waits in fixed-size bands', () => {
    const bandsWith = (...bands: number[]) =>
      Array.from({ length: WAIT_BANDS }, (_, band) => bands.filter((b) => b === band).length);
    expect(day.drivers).toEqual({
      'driver-1': { delivered: 2, units: 4, onTime: 1, totalMinutes: 65, bands: bandsWith(4, 9) },
      'driver-2': { delivered: 1, units: 1, onTime: 1, totalMinutes: 30, bands: bandsWith(6) },
    });
  });

  it('is on time at exactly the promised minutes, late one second after', () => {
    const exact = summarizeOperation(DAY, [delivered(30)]);
    const late = summarizeOperation(DAY, [
      delivered(30, 'driver-1', {
        deliveredAt: new Date(delivered(30).deliveredAt!.getTime() + 1000),
      }),
    ]);
    expect(exact.drivers['driver-1']?.onTime).toBe(1);
    expect(late.drivers['driver-1']?.onTime).toBe(0);
  });

  it('is all zeroes without orders', () => {
    const empty = summarizeOperation(DAY, []);
    expect(empty.orders).toBe(0);
    expect(empty.drivers).toEqual({});
    expect(Object.values(empty.byStatus).every((count) => count === 0)).toBe(true);
  });

  it('carries no money', () => {
    expect(JSON.stringify(day)).not.toMatch(/cents/i);
  });
});

describe('mergeOperation', () => {
  const first = summarizeOperation('2026-12-09', [delivered(10), delivered(50, 'driver-2')]);
  const second = summarizeOperation(DAY, DAY_ORDERS);
  const report = mergeOperation([first, second]);

  it('adds up the counts of the days', () => {
    expect(report.days).toBe(2);
    expect(report.orders).toBe(8);
    expect(report.byStatus.delivered).toBe(5);
    expect(report.cancelled.noEmptyCylinder).toBe(2);
    expect(report.refillUnits).toBe(6);
  });

  it('takes the median of every wait from the summed bands, not of the daily medians', () => {
    // Waits: 10, 20, 30, 45, 50; the middle one is in the band 30–34.
    expect(report.delivery).toEqual({
      delivered: 5,
      onTime: 3,
      averageMinutes: 31,
      medianMinutes: 33,
    });
  });

  it('gives each driver its stats over the range', () => {
    expect(report.drivers['driver-2']).toEqual({
      delivered: 2,
      onTime: 1,
      averageMinutes: 40,
      medianMinutes: 43,
      units: 2,
    });
  });

  it('has no times when nothing was delivered', () => {
    expect(mergeOperation([]).delivery).toEqual({
      delivered: 0,
      onTime: 0,
      averageMinutes: null,
      medianMinutes: null,
    });
  });
});
