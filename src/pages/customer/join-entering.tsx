import { useLayoutEffect, useRef } from 'react';
import { RetryButton } from '@/components/errors/error-actions';
import { focusHeadingWhenShown } from '@/lib/focus-heading';
import { useLongWait } from '@/lib/use-long-wait';
import { JoinSkeleton } from './join-frame';

// The panel after joining may take long on a weak signal, and the screen says it is coming: its
// heading still takes the focus when it arrives, unless the person acted meanwhile.
export const PANEL_HEADING_WAIT_MS = 30_000;

/** After this long without the panel, the files are most likely stuck on a weak signal. */
export const SLOW_ENTRY_MS = 10_000;

/**
 * Hands the focus on to the panel's heading if it is inside this screen as the screen goes: a key
 * pressed meanwhile (a Tab to "Reintentar") stopped the first wait, and the focus must not fall
 * to the page itself.
 */
function useFocusPassesOn() {
  const box = useRef<HTMLDivElement>(null);
  // A layout cleanup runs while the screen is still in the document: the focus can be asked.
  useLayoutEffect(() => {
    const node = box.current;
    return () => {
      if (node?.contains(document.activeElement)) focusHeadingWhenShown();
    };
  }, []);
  return box;
}

/**
 * Joined, and the files of the new panel on their way (PLAN 3.2). If they take long, the screen
 * says the joining is done and offers to load the panel again: the download that hangs is not
 * asked for twice by the router, so "Reintentar" opens the panel's address afresh.
 */
export function JoinEntering({ panelPath }: { panelPath: string }) {
  const isSlow = useLongWait(true, SLOW_ENTRY_MS);
  const box = useFocusPassesOn();
  return (
    <div ref={box} className="flex flex-col gap-4">
      <JoinSkeleton label="Entrando a tu panel" takesFocus />
      <div aria-live="polite">
        {isSlow && (
          <div className="flex flex-col items-start gap-4 rounded-xl bg-card p-6 shadow-card sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold">Ya te uniste. Está tardando por la señal.</p>
            <RetryButton
              variant="ink"
              size="md"
              className="sm:min-w-52"
              onClick={() => window.location.assign(panelPath)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
