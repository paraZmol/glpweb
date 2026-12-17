import { formatMoney } from '@/domain/money/format';
import type { DriverRow } from '@/features/reports/driver-rows';
import { countLabel, minutesLabel, percentLabel } from '@/features/reports/report-copy';
import { cn } from '@/lib/utils';
import { DRIVERS_CAPTION, ratingText } from './driver-table';
import { ValueText } from './value-text';

type DriverCardsProps = {
  rows: readonly DriverRow[];
  currency: string | null;
  className?: string;
};

function Datum({ term, value }: { term: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2">
      <dt className="text-sm text-muted-foreground">{term}</dt>
      <dd className="font-heading font-bold tabular-nums">
        <ValueText value={value} />
      </dd>
    </div>
  );
}

/** Phone: one block per driver, its figures in pairs (a nine-column table does not fit). */
export function DriverCards({ rows, currency, className }: DriverCardsProps) {
  return (
    <ul aria-label={DRIVERS_CAPTION} className={cn('flex flex-col divide-y', className)}>
      {rows.map((row) => (
        <li key={row.uid} className="py-4 first:pt-0 last:pb-0">
          <p className="font-bold wrap-anywhere">{row.name}</p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {countLabel(row.delivered, 'entrega', 'entregas')} ·{' '}
            {countLabel(row.units, 'balón', 'balones')}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2">
            <Datum term="Promedio" value={minutesLabel(row.averageMinutes)} />
            <Datum term="Típico" value={minutesLabel(row.medianMinutes)} />
            <Datum term="A tiempo" value={percentLabel(row.onTimePercent)} />
            <Datum term="Calificación" value={ratingText(row)} />
            {currency && (
              <>
                <Datum term="Ventas" value={formatMoney(row.sales?.totalCents ?? 0, currency)} />
                <Datum term="Efectivo" value={formatMoney(row.sales?.cashCents ?? 0, currency)} />
              </>
            )}
          </dl>
        </li>
      ))}
    </ul>
  );
}
