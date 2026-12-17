import { MAX_ORDERS_PER_REPORT_DAY, MAX_REPORT_RANGE_DAYS } from '../../domain/reports/constants';
import { ReportRangeError } from '../../domain/reports/errors';
import type { ReportRangeIssue } from '../../domain/reports/range';
import { describeTenancyError } from '../tenancy/tenancy-messages';

// What the report screens say (PLAN 8.1–8.2): errors and the notices of an incomplete report.

const RANGE_MESSAGES: Record<ReportRangeIssue, string> = {
  invalidDay: 'Elige fechas válidas.',
  reversed: 'La fecha de inicio va antes que la de fin.',
  future: 'Elige días hasta hoy.',
  tooLong: `Elige hasta ${MAX_REPORT_RANGE_DAYS} días.`,
};

export function describeReportError(error: unknown): string {
  if (error instanceof ReportRangeError) return RANGE_MESSAGES[error.issue];
  return describeTenancyError(error);
}

/** Under the figures when the range includes today or a day with an order still in progress. */
export const OPEN_DAYS_NOTICE =
  'Incluye pedidos en curso: las cifras pueden cambiar hasta que se entreguen o cancelen.';

/** When a day had more orders than the report reads. */
export const truncatedDaysNotice = (days: number) =>
  `${days === 1 ? 'Un día tuvo' : `${days} días tuvieron`} más de ${MAX_ORDERS_PER_REPORT_DAY.toLocaleString('es-PE')} pedidos: sus cifras están incompletas.`;

/** When the CSV reached its cap. */
export const truncatedCsvNotice = (rows: number) =>
  `El archivo tiene las primeras ${rows.toLocaleString('es-PE')} filas. Elige menos días para ver el resto.`;
