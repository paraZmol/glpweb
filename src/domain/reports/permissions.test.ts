// PLAN §11 2026-12-16, glp-domain §6.14: only the owner reads money; the dispatcher reads the
// operation; a driver reads no report.
import { describe, expect, it } from 'vitest';
import { canExportCsv, canReadReports, canReadSales } from './permissions';

describe('who reads the reports', () => {
  it.each([
    ['owner', true, true, true],
    ['dispatcher', true, false, false],
    ['driver', false, false, false],
  ] as const)('%s: operation %s, sales %s, CSV %s', (role, operation, sales, csv) => {
    expect(canReadReports(role)).toBe(operation);
    expect(canReadSales(role)).toBe(sales);
    expect(canExportCsv(role)).toBe(csv);
  });
});
