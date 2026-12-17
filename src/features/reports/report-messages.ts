import { MAX_ORDERS_PER_REPORT_DAY, MAX_REPORT_RANGE_DAYS } from '../../domain/reports/constants';
import { ReportRangeError } from '../../domain/reports/errors';
import type { ReportRangeIssue } from '../../domain/reports/range';
import type { ReportDay } from '../../domain/reports/report-day';
import { describeTenancyError } from '../tenancy/tenancy-messages';
import { rangeLabel } from './report-copy';

// What the report screens say (PLAN 8.1–8.2): errors and the notices of an incomplete report.

const RANGE_MESSAGES: Record<ReportRangeIssue, string> = {
  invalidDay: 'Elige fechas válidas.',
  reversed: 'La fecha de inicio va antes que la de fin.',
  future: 'No se pueden elegir días futuros.',
  tooLong: `El rango es de ${MAX_REPORT_RANGE_DAYS} días como máximo.`,
};

export function describeReportError(error: unknown): string {
  if (error instanceof ReportRangeError) return RANGE_MESSAGES[error.issue];
  return describeTenancyError(error);
}

/** Under the figures when the range includes today or a day with an order still in progress. */
export const OPEN_DAYS_NOTICE =
  'Hay pedidos que aún no terminan. Las cifras pueden cambiar cuando se entreguen o se cancelen.';

/** Under the custom dates. */
export const RANGE_HINT = `Puedes elegir hasta ${MAX_REPORT_RANGE_DAYS} días a la vez.`;

/** When a day had more orders than the report reads: which days, so the reader can check them. */
export function truncatedDaysNotice(days: readonly ReportDay[]): string {
  const cap = MAX_ORDERS_PER_REPORT_DAY.toLocaleString('es-PE');
  const named = days.map((day) => rangeLabel({ from: day, to: day }));
  const which =
    named.length === 1 ? `el ${named[0]} tuvo` : `los días ${named.join(', ')} tuvieron`;
  return `Atención: ${which} más de ${cap} pedidos y aquí no se cuentan todos. Sus cifras están incompletas.`;
}

/** When the CSV reached its cap. */
export const truncatedCsvNotice = (rows: number) =>
  `El archivo se cortó en las primeras ${rows.toLocaleString('es-PE')} filas. Elige menos días y descárgalo de nuevo.`;
