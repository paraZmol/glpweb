// PLAN 8.1: what the report screens say.
import { describe, expect, it } from 'vitest';
import { ReportRangeError } from '../../domain/reports/errors';
import { PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeReportError, truncatedCsvNotice, truncatedDaysNotice } from './report-messages';

describe('describeReportError', () => {
  it.each([
    ['tooLong', 'El rango es de 31 días como máximo.'],
    ['future', 'No se pueden elegir días futuros.'],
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
  it('names the day or the days that were cut', () => {
    expect(truncatedDaysNotice(['2026-12-12'])).toMatch(
      /^Atención: el 12 dic\.? 2026 tuvo más de 1,000 pedidos y aquí no se cuentan todos\. Sus cifras están incompletas\.$/,
    );
    expect(truncatedDaysNotice(['2026-12-12', '2026-12-13'])).toMatch(
      /^Atención: los días 12 dic\.? 2026, 13 dic\.? 2026 tuvieron/,
    );
  });

  it('says how many rows the file has', () => {
    expect(truncatedCsvNotice(3000)).toBe(
      'El archivo se cortó en las primeras 3,000 filas. Elige menos días y descárgalo de nuevo.',
    );
  });
});
