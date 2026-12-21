import { Check } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useCallback, useState } from 'react';
import { Button } from '@/components/common/button';
import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import { ICON_STROKE } from '@/lib/icons';
import { listItemVariants } from '@/lib/motion';

const NO_PIN_YET = 'Primero marca el punto: busca la dirección o toca el mapa.';

export type PointPickerProps = {
  /** The point already in use, if any: the map opens on it. */
  startPoint: GeoPoint | null;
  onChoose: (point: GeoPoint) => void;
  /** False when another button of the screen is already the main action. */
  isMainAction: boolean;
};

/**
 * The address search and the map of "Entregar en" (PLAN 4.8), downloaded only when the person
 * opens them: the home stays light. The pin can be searched, tapped, dragged or typed, and the
 * list changes only when the person says "Buscar desde este punto", so a stray tap on the map
 * never replaces the point by itself.
 */
export default function PointPicker({ startPoint, onChoose, isMainAction }: PointPickerProps) {
  const isReduced = useReducedMotion() ?? false;
  const [draft, setDraft] = useState<GeoPoint | null>(startPoint);
  const [error, setError] = useState<string | undefined>();
  const place = useCallback((point: GeoPoint) => {
    setDraft(point);
    setError(undefined);
  }, []);
  const confirm = () => (draft ? onChoose(draft) : setError(NO_PIN_YET));

  return (
    <m.div {...listItemVariants(0, isReduced)}>
      <PinPicker point={draft} onChange={place} error={error} canLocate={false}>
        <Button variant={isMainAction ? 'primary' : 'ink'} onClick={confirm}>
          <Check aria-hidden="true" strokeWidth={ICON_STROKE} />
          Buscar desde este punto
        </Button>
      </PinPicker>
    </m.div>
  );
}
