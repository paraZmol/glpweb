import { shareOf } from '@/features/reports/report-copy';
import { cn } from '@/lib/utils';

export interface BarRow {
  key: string;
  label: string;
  /** The figure that sets the length of the bar. */
  value: number;
  /** How the figure is written ("12", "S/ 380.00"). */
  valueText: string;
  /** A grey second figure after the first ("8 pedidos"). */
  detail?: string;
}

type BarListProps = {
  /** Names the list for a screen reader ("Pedidos por estado"). */
  label: string;
  rows: readonly BarRow[];
  /** The length of a full bar; the largest value when absent. */
  total?: number;
  className?: string;
};

/**
 * A horizontal bar chart written as a list: every row says its figure in words, so the bar only
 * helps the eye compare (it is hidden from a screen reader and never the only datum). One colour,
 * the chart's first, on the muted track.
 */
export function BarList({ label, rows, total, className }: BarListProps) {
  const full = total ?? Math.max(0, ...rows.map((row) => row.value));
  return (
    <ul aria-label={label} className={cn('flex flex-col gap-3.5', className)}>
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 font-semibold wrap-anywhere">{row.label}</span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="font-heading font-bold">{row.valueText}</span>
              {row.detail && (
                <span className="ml-1.5 text-sm text-muted-foreground">{row.detail}</span>
              )}
            </span>
          </div>
          <div
            aria-hidden="true"
            data-bar=""
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              data-bar=""
              className="h-full origin-left rounded-full bg-chart-1 outline-1 -outline-offset-1 outline-foreground/30"
              style={{ transform: `scaleX(${shareOf(row.value, full)})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
