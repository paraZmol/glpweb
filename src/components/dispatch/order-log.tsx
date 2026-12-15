import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { OrderLogEntry } from '@/domain/orders/history';
import { ACTOR_LABELS, describeLogEntry } from '@/features/orders/office-copy';
import { formatDayTime } from '@/lib/format-date';

type OrderLogProps = {
  /** Null while it loads. */
  entries: readonly OrderLogEntry[] | null;
  hasFailed: boolean;
  driverNames: ReadonlyMap<string, string>;
  onRetry: () => void;
};

/** The bitácora of an order, oldest first: what changed, who did it, when, and its note. */
export function OrderLog({ entries, hasFailed, driverNames, onRetry }: OrderLogProps) {
  if (hasFailed && !entries) {
    return (
      <p className="text-sm text-muted-foreground">
        No pudimos cargar la bitácora.{' '}
        <button type="button" onClick={onRetry} className="font-semibold text-foreground underline">
          Reintentar
        </button>
      </p>
    );
  }
  if (!entries) {
    return (
      <LoadingRegion label="Cargando la bitácora" className="flex flex-col gap-2">
        <Bone className="h-10" />
        <Bone className="h-10" />
      </LoadingRegion>
    );
  }
  return (
    <ol aria-label="Bitácora del pedido" className="flex flex-col divide-y">
      {entries.map((entry, index) => (
        <li key={`${entry.at.getTime()}-${index}`} className="flex flex-col gap-0.5 py-2.5">
          <p className="font-semibold">{describeLogEntry(entry, driverNames)}</p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {formatDayTime(entry.at, DEFAULT_TIMEZONE)} · {ACTOR_LABELS[entry.byRole]}
          </p>
          {entry.note && <p className="text-sm wrap-anywhere">Nota: {entry.note}</p>}
        </li>
      ))}
    </ol>
  );
}
