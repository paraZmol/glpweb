// PLAN 8.1, §11 2026-12-16: a stored day summary reads back as the domain wrote it; one of
// another version or of a day that does not exist reads as missing, so it is computed again.
import { describe, expect, it } from 'vitest';
import { DAY_SUMMARY_VERSION } from '../domain/reports/constants';
import { summarizeOperation } from '../domain/reports/operations';
import { summarizeSales } from '../domain/reports/sales';
import { delivered, order } from '../domain/reports/test-fixtures';
import { parseDayOperation, parseDaySales } from './report-converters';

const DAY = '2026-12-10';
const ORDERS = [delivered(20), delivered(45, 'driver-2'), order({ status: 'onTheWay' })];
const SIGNED = { version: DAY_SUMMARY_VERSION, computedBy: 'owner-a', computedAt: null };
const operation = summarizeOperation(DAY, ORDERS);
const sales = summarizeSales(DAY, 'PEN', ORDERS);

describe('parseDayOperation', () => {
  it('reads back what the domain stored', () => {
    expect(parseDayOperation(DAY, 'p', { ...operation, ...SIGNED })).toEqual(operation);
  });

  it.each([
    ['another version', DAY, { version: DAY_SUMMARY_VERSION + 1 }],
    ['another day inside', DAY, { day: '2026-12-11' }],
    ['a day that does not exist', '2026-02-30', { day: '2026-02-30' }],
  ])('reads %s as missing', (_label, id, change) => {
    expect(parseDayOperation(id, 'p', { ...operation, ...SIGNED, ...change })).toBeNull();
  });

  it('reads a malformed count as 0 and sorts the waits', () => {
    const parsed = parseDayOperation(DAY, 'p', {
      ...operation,
      ...SIGNED,
      orders: 'many',
      byStatus: { delivered: 2.5 },
      drivers: { 'driver-1': { delivered: 1, minutes: [30, 'x', 10] } },
    });
    expect(parsed?.orders).toBe(0);
    expect(parsed?.byStatus.delivered).toBe(0);
    expect(parsed?.byStatus.pending).toBe(0);
    expect(parsed?.drivers['driver-1']).toEqual({
      delivered: 1,
      units: 0,
      onTime: 0,
      minutes: [10, 30],
    });
  });
});

describe('parseDaySales', () => {
  it('reads back what the domain stored', () => {
    expect(parseDaySales(DAY, 'p', { ...sales, ...SIGNED })).toEqual(sales);
  });

  it('reads another version as missing', () => {
    expect(parseDaySales(DAY, 'p', { ...sales, ...SIGNED, version: 0 })).toBeNull();
  });

  it('fills a missing method with zeroes', () => {
    const parsed = parseDaySales(DAY, 'p', { ...sales, ...SIGNED, byMethod: {} });
    expect(parsed?.byMethod.plin).toEqual({ count: 0, cents: 0 });
  });
});
