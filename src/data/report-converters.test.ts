// PLAN 8.1, §11 2026-12-16: a stored day summary reads back as the domain wrote it; one of
// another version or of a day that does not exist reads as missing, so it is computed again.
import { describe, expect, it } from 'vitest';
import { DAY_SUMMARY_VERSION } from '../domain/reports/constants';
import { encodeDrivers } from '../domain/reports/driver-codec';
import { summarizeOperation } from '../domain/reports/operations';
import { summarizeSales } from '../domain/reports/sales';
import { delivered, order } from '../domain/reports/test-fixtures';
import { parseDayOperation, parseDaySales } from './report-converters';

const DAY = '2026-12-10';
const ORDERS = [delivered(20), delivered(45, 'driver-2'), order({ status: 'onTheWay' })];
const SIGNED = { version: DAY_SUMMARY_VERSION, computedBy: 'owner-a', computedAt: null };
const operation = summarizeOperation(DAY, ORDERS);
const sales = summarizeSales(DAY, 'PEN', ORDERS);
/** The operation as the repository stores it: its drivers as one text. */
const storedOperation = { ...operation, drivers: encodeDrivers(operation.drivers) };

describe('parseDayOperation', () => {
  it('reads back what the domain stored, with who stored it', () => {
    expect(parseDayOperation(DAY, 'p', { ...storedOperation, ...SIGNED })).toEqual({
      ...operation,
      computedBy: 'owner-a',
    });
  });

  it.each([
    ['another version', DAY, { version: DAY_SUMMARY_VERSION + 1 }],
    ['another day inside', DAY, { day: '2026-12-11' }],
    ['a day that does not exist', '2026-02-30', { day: '2026-02-30' }],
    ['no one who stored it', DAY, { computedBy: '' }],
  ])('reads %s as missing', (_label, id, change) => {
    expect(parseDayOperation(id, 'p', { ...storedOperation, ...SIGNED, ...change })).toBeNull();
  });

  it('reads a malformed count as 0 and malformed drivers as none', () => {
    const parsed = parseDayOperation(DAY, 'p', {
      ...storedOperation,
      ...SIGNED,
      orders: 'many',
      byStatus: { delivered: 2.5 },
      drivers: { 'driver-1': { delivered: 1 } },
    });
    expect(parsed?.orders).toBe(0);
    expect(parsed?.byStatus.delivered).toBe(0);
    expect(parsed?.byStatus.pending).toBe(0);
    expect(parsed?.drivers).toEqual({});
  });
});

describe('parseDaySales', () => {
  it('reads back what the domain stored, with who stored it', () => {
    expect(parseDaySales(DAY, 'p', { ...sales, ...SIGNED })).toEqual({
      ...sales,
      computedBy: 'owner-a',
    });
  });

  it('keeps at most the cap of product lines and caps their texts', () => {
    const products = Object.fromEntries(
      Array.from({ length: 70 }, (_, i) => [`k${i}`, { name: 'x'.repeat(500) }]),
    );
    const parsed = parseDaySales(DAY, 'p', { ...sales, ...SIGNED, products });
    expect(Object.keys(parsed?.products ?? {})).toHaveLength(60);
    expect(parsed?.products.k0?.name).toHaveLength(60);
  });

  it('reads another version as missing', () => {
    expect(parseDaySales(DAY, 'p', { ...sales, ...SIGNED, version: 0 })).toBeNull();
  });

  it('fills a missing method with zeroes', () => {
    const parsed = parseDaySales(DAY, 'p', { ...sales, ...SIGNED, byMethod: {} });
    expect(parsed?.byMethod.plin).toEqual({ count: 0, cents: 0 });
  });
});
