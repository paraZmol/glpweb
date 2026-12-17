// PLAN 8.2, §11 2026-12-16: the owner exports orders and shifts of up to 31 days; nobody else.
import { describe, expect, it, vi } from 'vitest';
import { MAX_CSV_ORDERS, MAX_CSV_SHIFTS } from '../../domain/reports/constants';
import { ReportRangeError } from '../../domain/reports/errors';
import { delivered } from '../../domain/reports/test-fixtures';
import { shift } from '../../domain/shifts/test-fixtures';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { type CsvRequest, type CsvSource, exportOrdersCsv, exportShiftsCsv } from './export-csv';

const NOW = new Date('2026-12-12T15:00:00Z');

const request = (change: Partial<CsvRequest> = {}): CsvRequest => ({
  distributorId: 'dist-a',
  role: 'owner',
  currency: 'PEN',
  range: { from: '2026-12-01', to: '2026-12-10' },
  now: NOW,
  ...change,
});

function source(truncated = false): CsvSource {
  return {
    listOrdersMadeIn: vi.fn(async () => ({
      items: [delivered(20, 'driver-1', { id: 'o1' }), delivered(30, 'driver-1', { id: 'o2' })],
      truncated,
    })),
    listShiftsOpenedIn: vi.fn(async () => ({
      items: [shift({ id: 's1', status: 'closed', endOdometerKm: 1210 }), shift({ id: 's2' })],
      truncated,
    })),
    getSettlement: vi.fn(async () => null),
  };
}

describe('exportOrdersCsv', () => {
  it('names the file by its days and writes one row per order', async () => {
    const file = await exportOrdersCsv(request(), new Map(), source());
    expect(file.fileName).toBe('pedidos-2026-12-01-a-2026-12-10.csv');
    expect(file.rows).toBe(2);
    expect(file.content.split('\r\n')).toHaveLength(4);
    expect(file.truncated).toBe(false);
  });

  it('reads with the cap and says when it left orders out', async () => {
    const reads = source(true);
    const file = await exportOrdersCsv(request(), new Map(), reads);
    expect(reads.listOrdersMadeIn).toHaveBeenCalledWith(
      'dist-a',
      { start: new Date('2026-12-01T05:00:00Z'), end: new Date('2026-12-11T05:00:00Z') },
      MAX_CSV_ORDERS,
    );
    expect(file.truncated).toBe(true);
  });

  it.each(['dispatcher', 'driver'] as const)('refuses the %s', async (role) => {
    await expect(exportOrdersCsv(request({ role }), new Map(), source())).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('refuses a range of more than 31 days', async () => {
    await expect(
      exportOrdersCsv(
        request({ range: { from: '2026-10-01', to: '2026-12-01' } }),
        new Map(),
        source(),
      ),
    ).rejects.toEqual(new ReportRangeError('tooLong'));
  });
});

describe('exportShiftsCsv', () => {
  it('reads the settlement of each settled shift only', async () => {
    const reads = source();
    const file = await exportShiftsCsv(
      request({ range: { from: '2026-12-10', to: '2026-12-10' } }),
      reads,
    );
    expect(reads.getSettlement).toHaveBeenCalledTimes(1);
    expect(reads.getSettlement).toHaveBeenCalledWith('dist-a', 's1');
    expect(reads.listShiftsOpenedIn).toHaveBeenCalledWith(
      'dist-a',
      expect.any(Object),
      MAX_CSV_SHIFTS,
    );
    expect(file.fileName).toBe('jornadas-2026-12-10.csv');
    expect(file.rows).toBe(2);
  });

  it('refuses the dispatcher', async () => {
    await expect(exportShiftsCsv(request({ role: 'dispatcher' }), source())).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});
