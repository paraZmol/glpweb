import { formatMoney } from '@/domain/money/format';
import type { DriverRow } from '@/features/reports/driver-rows';
import { minutesLabel, percentLabel, scoreLabel } from '@/features/reports/report-copy';
import { cn } from '@/lib/utils';
import { ValueText } from './value-text';

// On paper the nine columns of the owner fit an A4 page: a smaller letter, closer columns.
const CELL =
  'py-3 pl-4 print:pl-2.5 text-right tabular-nums whitespace-nowrap first:pl-0 first:text-left';
const HEAD = `${CELL} align-bottom text-sm print:text-xs font-semibold text-muted-foreground`;

export const NO_RATING = 'Sin calificar';

/** The name of the table and of the phone's list, for a screen reader. */
export const DRIVERS_CAPTION = 'Entregas por persona de reparto';

/** "4,3 (12)", or "Sin calificar". */
export const ratingText = (row: DriverRow) =>
  row.rating ? `${scoreLabel(row.rating.averageScore)} (${row.rating.count})` : NO_RATING;

type DriverTableProps = {
  rows: readonly DriverRow[];
  /** The owner's columns of money. */
  currency: string | null;
  className?: string;
};

/** Desktop: one line per driver, every figure in its column. */
export function DriverTable({ rows, currency, className }: DriverTableProps) {
  const heads = [
    'Nombre',
    'Entregas',
    'Balones',
    'Promedio',
    'Típico',
    'A tiempo',
    'Calificación',
    ...(currency ? ['Ventas', 'Efectivo'] : []),
  ];
  return (
    <table className={cn('w-full border-collapse print:text-xs', className)}>
      <caption className="sr-only">{DRIVERS_CAPTION}</caption>
      <thead>
        <tr className="border-b">
          {heads.map((head) => (
            <th key={head} scope="col" className={HEAD}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((row) => (
          <tr key={row.uid}>
            <th scope="row" className={cn(CELL, 'font-semibold whitespace-normal wrap-anywhere')}>
              {row.name}
            </th>
            <td className={cn(CELL, 'font-heading font-bold')}>{row.delivered}</td>
            <td className={CELL}>{row.units}</td>
            <td className={CELL}>
              <ValueText value={minutesLabel(row.averageMinutes)} />
            </td>
            <td className={CELL}>
              <ValueText value={minutesLabel(row.medianMinutes)} />
            </td>
            <td className={CELL}>
              <ValueText value={percentLabel(row.onTimePercent)} />
            </td>
            <td className={cn(CELL, !row.rating && 'text-muted-foreground')}>{ratingText(row)}</td>
            {currency && (
              <>
                <td className={cn(CELL, 'font-heading font-bold')}>
                  {formatMoney(row.sales?.totalCents ?? 0, currency)}
                </td>
                <td className={CELL}>{formatMoney(row.sales?.cashCents ?? 0, currency)}</td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
