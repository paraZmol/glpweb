// PLAN 8.1: what the report screens say.
import { describe, expect, it } from 'vitest';
import { ReportRangeError } from '../../domain/reports/errors';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeReportError, truncatedCsvNotice, truncatedDaysNotice } from './report-messages';

describe('describeReportError', () => {
  it.each([
    ['tooLong', 'Elige hasta 31 días.'],
    ['future', 'Elige días hasta hoy.'],
    ['reversed', 'La fecha de inicio va antes que la de fin.'],
    ['invalidDay', 'Elige fechas válidas.'],
  ] as const)('says %s', (issue, message) => {
    expect(describeReportError(new ReportRangeError(issue))).toBe(message);
  });

  it('falls back to the common messages', () => {
    expect(describeReportError(new PermissionDeniedError())).toEqual(expect.any(String));
  });
});

describe('notices', () => {
  it('counts one day or several', () => {
    expect(truncatedDaysNotice(1)).toBe(
      'Un día tuvo más de 1,000 pedidos: sus cifras están incompletas.',
    );
    expect(truncatedDaysNotice(2)).toMatch(/^2 días tuvieron/);
  });

  it('says how many rows the file has', () => {
    expect(truncatedCsvNotice(3000)).toBe(
      'El archivo tiene las primeras 3,000 filas. Elige menos días para ver el resto.',
    );
  });
});
