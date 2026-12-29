import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/common/button';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { formatTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';

// In the driver's ambient the action is a 56 px outlined button (a hand with a glove, on the
// move); in the office and for the customer it stays the quiet underlined line.
const DRIVER_TOUCH = [
  'in-data-[ambient=driver]:h-14 in-data-[ambient=driver]:px-6 in-data-[ambient=driver]:no-underline! in-data-[ambient=driver]:[&>span]:no-underline!',
  'in-data-[ambient=driver]:bg-card in-data-[ambient=driver]:inset-ring-2 in-data-[ambient=driver]:inset-ring-foreground',
].join(' ');

// Said only where the strip "Sin conexión" is not up (a read that failed with the device online):
// with it, `data-offline-echo` steps aside (index.css) and the phrase is said once.
const OFFLINE_SEEN = 'Sin conexión: mostrando lo último que vimos';

type RefreshLineProps = {
  /** When the order was last read; null before the first read lands. */
  seenAt: Date | null;
  isOffline: boolean;
  onReload: () => void;
  /**
   * What the hour is called. A live screen is "Actualizado" (it follows by itself); a list that is
   * only read when asked says "Lista leída": the hour it was read, nothing more.
   */
  seenLabel?: string;
  /** With a connection but a failed read: what to say instead of the offline words. */
  failure?: string | null;
  /** A new read is on its way while the old copy stays: "Actualizando…" beside the hour. */
  isBusy?: boolean;
  /** Offline, after the old-copy words: what to do (for a screen read only when asked). */
  offlineHint?: string;
};

/** "Actualizar" with the hour of the last read, and a plain word when it is an old copy. */
export function RefreshLine({
  seenAt,
  isOffline,
  onReload,
  seenLabel = 'Actualizado',
  failure = null,
  isBusy = false,
  offlineHint,
}: RefreshLineProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Button variant="quiet" className={DRIVER_TOUCH} onClick={onReload}>
        <RefreshCw aria-hidden="true" strokeWidth={ICON_STROKE} />
        Actualizar
      </Button>
      <p role="status" className="text-sm text-muted-foreground in-data-[ambient=driver]:text-base">
        {seenAt && (
          <span className="tabular-nums">
            {seenLabel} {formatTime(seenAt, DEFAULT_TIMEZONE)}
          </span>
        )}
        {isBusy && <span>{seenAt && ' · '}Actualizando…</span>}
        {!isOffline && failure && (
          <span className="block font-semibold text-foreground">{failure}</span>
        )}
        {isOffline && (
          <span className="block font-semibold text-foreground">
            <span data-offline-echo="" className="block">
              {OFFLINE_SEEN}
            </span>
            {offlineHint && <span className="block font-normal">{offlineHint}</span>}
          </span>
        )}
      </p>
    </div>
  );
}
