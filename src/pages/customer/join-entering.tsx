import { useState } from 'react';
import { Button } from '@/components/common/button';
import { useLongWait } from '@/lib/use-long-wait';
import { JoinSkeleton } from './join-frame';

// The panel after joining may take long on a weak signal, and the screen says it is coming: its
// heading still takes the focus when it arrives, unless the person acted meanwhile.
export const PANEL_HEADING_WAIT_MS = 30_000;

/** After this long without the panel, the files are most likely stuck on a weak signal. */
export const SLOW_ENTRY_MS = 10_000;

/**
 * Joined, and the files of the new panel on their way (PLAN 3.2). If they take long, the screen
 * says the joining is done and offers to load the panel again: the download that hangs is not
 * asked for twice by the router, so "Reintentar" opens the panel's address afresh.
 */
export function JoinEntering({ panelPath }: { panelPath: string }) {
  const isSlow = useLongWait(true, SLOW_ENTRY_MS);
  const [isRetrying, setRetrying] = useState(false);
  const retry = () => {
    setRetrying(true);
    window.location.assign(panelPath);
  };
  return (
    <div className="flex flex-col gap-4">
      <JoinSkeleton label="Entrando a tu panel" takesFocus />
      <div aria-live="polite">
        {isSlow && (
          <div className="flex flex-col items-start gap-4 rounded-xl bg-card p-6 shadow-card sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold">Ya te uniste. Está tardando por la señal.</p>
            <Button
              type="button"
              variant="ink"
              loading={isRetrying}
              loadingLabel="Reintentando…"
              onClick={retry}
            >
              Reintentar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
