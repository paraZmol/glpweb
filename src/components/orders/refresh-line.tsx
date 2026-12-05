import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/common/button';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { formatTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';

const OFFLINE_SEEN = 'Sin conexión: mostrando lo último que vimos';

type RefreshLineProps = {
  /** When the order was last read; null before the first read lands. */
  seenAt: Date | null;
  isOffline: boolean;
  onReload: () => void;
};

/** "Actualizar" with the hour of the last read, and a plain word when it is an old copy. */
export function RefreshLine({ seenAt, isOffline, onReload }: RefreshLineProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Button variant="quiet" onClick={onReload}>
        <RefreshCw aria-hidden="true" strokeWidth={ICON_STROKE} />
        Actualizar
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {seenAt && (
          <span className="tabular-nums">Actualizado {formatTime(seenAt, DEFAULT_TIMEZONE)}</span>
        )}
        {isOffline && <span className="block font-semibold text-foreground">{OFFLINE_SEEN}</span>}
      </p>
    </div>
  );
}
