import { describe, expect, it } from 'vitest';
import { mergeOperation, summarizeOperation } from '../../domain/reports/operations';
import { mergeSales, summarizeSales } from '../../domain/reports/sales';
import { DAY, delivered } from '../../domain/reports/test-fixtures';
import { driverRowsOf, UNKNOWN_DRIVER } from './driver-rows';
import type { Report } from './load-report';

const ORDERS = [delivered(20, 'driver-1'), delivered(40, 'driver-2'), delivered(10, 'driver-2')];

function reportOf(withSales: boolean): Report {
  return {
    range: { from: DAY, to: DAY },
    operation: mergeOperation([summarizeOperation(DAY, ORDERS)]),
    sales: withSales ? mergeSales('PEN', [summarizeSales(DAY, 'PEN', ORDERS)]) : null,
    ratings: { 'driver-3': { count: 1, averageScore: 5 } },
    ratingsTruncated: false,
    openDays: [],
    truncatedDays: [],
  };
}

// PLAN 8.1: one row per driver, the money only in the owner's report.
describe('driverRowsOf', () => {
  const names = new Map([
    ['driver-1', 'C. Repartidor'],
    ['driver-2', 'O. Repartidora'],
  ]);

  it('puts the driver with most deliveries first, with its times and punctuality', () => {
    const [first, second] = driverRowsOf(reportOf(false), names);

    expect(first).toMatchObject({
      name: 'O. Repartidora',
      delivered: 2,
      averageMinutes: 25,
      onTimePercent: 50,
    });
    expect(second).toMatchObject({ name: 'C. Repartidor', delivered: 1, onTimePercent: 100 });
  });

  it('keeps a rated driver without deliveries in the range, named as gone when unknown', () => {
    const rated = driverRowsOf(reportOf(false), names).find((row) => row.uid === 'driver-3');

    expect(rated).toMatchObject({ name: UNKNOWN_DRIVER, delivered: 0, onTimePercent: null });
    expect(rated?.rating).toEqual({ count: 1, averageScore: 5 });
  });

  it('carries the sales of each driver only when the report has money', () => {
    expect(driverRowsOf(reportOf(false), names).every((row) => row.sales === null)).toBe(true);
    expect(driverRowsOf(reportOf(true), names)[0]?.sales).toMatchObject({
      delivered: 2,
      totalCents: 10400,
      cashCents: 10400,
    });
  });
});
