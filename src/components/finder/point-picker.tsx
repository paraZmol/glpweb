import { Check } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { PinMap } from '@/components/map/pin-map';
import { parseCoordinates } from '@/domain/geo/coordinates';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';
import { listItemVariants } from '@/lib/motion';
import { ManualLocation } from './manual-location';

const NO_MARK_YET = 'Primero toca el mapa en el lugar de tu casa.';

export type PointPickerProps = {
  /** The point already in use, if any: the map opens on it. */
  startPoint: GeoPoint | null;
  onChoose: (point: GeoPoint) => void;
};

/**
 * The map of "Entregar en" (PLAN 4.8), downloaded only when the person opens it: to put the
 * mark where the search could not, or to move it to the right door. The list changes only on
 * "Buscar desde este punto", so a stray tap never replaces the point by itself. The typed
 * coordinates are the last way, under it.
 */
export default function PointPicker({ startPoint, onChoose }: PointPickerProps) {
  const isReduced = useReducedMotion() ?? false;
  const [draft, setDraft] = useState<GeoPoint | null>(startPoint);
  const [error, setError] = useState<string | undefined>();
  const answerRef = useRef<HTMLDivElement>(null);
  const shownDraft = useRef(draft);
  // The tap is answered under the map: once the line has grown to say so, it and its button come
  // into view, never hidden under the edge of a phone (ux-reviewer, 2026-12-22).
  useEffect(() => {
    if (shownDraft.current === draft) return;
    shownDraft.current = draft;
    answerRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: isReduced ? 'auto' : 'smooth',
    });
  }, [draft, isReduced]);
  const place = (point: GeoPoint) => {
    setDraft(point);
    setError(undefined);
  };
  const typed = (text: string) => {
    const point = parseCoordinates(text);
    if (point) place(point);
    return point !== null;
  };

  return (
    <m.div {...listItemVariants(0, isReduced)} className="flex flex-col gap-3">
      <PinMap
        point={draft}
        onPick={place}
        belowMap={
          <div ref={answerRef} className="flex scroll-mb-4 flex-col gap-3 py-1">
            <p aria-live="polite" className="text-sm">
              {draft ? (
                'Marca puesta. Arrástrala o toca otro lugar para moverla.'
              ) : (
                <span
                  className={error ? 'font-semibold text-destructive' : 'text-muted-foreground'}
                >
                  {error ?? 'Toca el mapa en el lugar de tu casa.'}
                </span>
              )}
            </p>
            <Button variant="ink" onClick={() => (draft ? onChoose(draft) : setError(NO_MARK_YET))}>
              <Check aria-hidden="true" strokeWidth={ICON_STROKE} />
              Buscar desde este punto
            </Button>
          </div>
        }
      />
      <ManualLocation onSubmit={typed} startsOpen={false} />
    </m.div>
  );
}
