import { LoaderCircle, LocateFixed, Search } from 'lucide-react';
import { lazy, Suspense, useId, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { parseCoordinates } from '@/domain/geo/coordinates';
import { GEOLOCATION_FAILURE_TEXT } from '@/features/location/location-messages';
import type { DeliveryLocation } from '@/features/location/use-delivery-location';
import { ICON_STROKE } from '@/lib/icons';
import { useDelayedFlag } from '@/lib/use-delayed-flag';
import { ManualLocation } from './manual-location';
import type { PointPickerProps } from './point-picker';

// Said BEFORE the browser asks for the permission (tracking-pwa §1).
const WHY =
  'Tu ubicación se usa solo para ver qué distribuidoras llegan hasta ti. Queda en este dispositivo, no en tu cuenta.';
const PICKER_UNAVAILABLE =
  'No pudimos abrir el buscador de direcciones (revisa tu conexión). Puedes usar tu ubicación o escribir las coordenadas.';

/** If its code never arrives (offline before it was cached), the typed coordinates remain. */
function PickerUnavailable({ onChoose }: PointPickerProps) {
  const typed = (text: string) => {
    const point = parseCoordinates(text);
    if (point) onChoose(point);
    return point !== null;
  };
  return (
    <div className="flex flex-col gap-3">
      <InlineAlert tone="info">{PICKER_UNAVAILABLE}</InlineAlert>
      <ManualLocation onSubmit={typed} startsOpen />
    </div>
  );
}

// The map and the search are a separate download: the first load of the home has a budget.
const PointPicker = lazy(() =>
  import('./point-picker').catch(() => ({ default: PickerUnavailable })),
);

/** The shape of the picker while its code arrives: search box, its button and the map. */
function PickerBones() {
  return (
    <LoadingRegion label="Cargando el buscador de direcciones" className="flex flex-col gap-3">
      <Bone className="h-5 w-44" />
      <Bone className="h-12 w-full rounded-lg" />
      <Bone className="h-12 w-28 rounded-full" />
      <Bone className="mt-1 h-60 w-full rounded-lg sm:h-72 lg:h-96" />
    </LoadingRegion>
  );
}

type LocationChoicesProps = {
  delivery: DeliveryLocation;
  isMainAction: boolean;
};

/**
 * The ways of giving the point of "Entregar en" (PLAN 2.6, 4.8): the device's position, or an
 * address searched and a pin on the map, with the typed coordinates as the last resort inside.
 */
export function LocationChoices({ delivery, isMainAction }: LocationChoicesProps) {
  const { location, locateState, locate, choosePoint, forget } = delivery;
  const whyId = useId();
  const pickerId = useId();
  const [isPicking, setPicking] = useState(false);
  const isLocating = locateState.status === 'locating';
  // The 300 ms rule: a fast answer never flashes "Buscando…"; a slow one says it is working.
  const showsSearching = useDelayedFlag(isLocating);
  const locatesFirst = isMainAction && location === null && !isPicking;

  return (
    <div className="mt-4 flex flex-col gap-3 border-t pt-4">
      <p id={whyId} className="text-sm text-muted-foreground">
        {WHY}
      </p>
      {locateState.status === 'failed' && (
        <InlineAlert tone="info">{GEOLOCATION_FAILURE_TEXT[locateState.reason]}</InlineAlert>
      )}
      <Button
        variant={locatesFirst ? 'primary' : 'ink'}
        aria-describedby={whyId}
        aria-busy={isLocating || undefined}
        onClick={isLocating ? undefined : locate}
      >
        {showsSearching ? (
          <LoaderCircle
            aria-hidden="true"
            strokeWidth={ICON_STROKE}
            className="motion-safe:animate-spin"
          />
        ) : (
          <LocateFixed aria-hidden="true" strokeWidth={ICON_STROKE} />
        )}
        {showsSearching ? 'Buscando…' : 'Usar mi ubicación'}
      </Button>
      <Button
        variant={isPicking ? 'quiet' : 'line'}
        aria-expanded={isPicking}
        aria-controls={isPicking ? pickerId : undefined}
        onClick={() => setPicking(!isPicking)}
      >
        <Search aria-hidden="true" strokeWidth={ICON_STROKE} />
        Buscar mi dirección en el mapa
      </Button>
      {isPicking && (
        <div id={pickerId} className="rounded-xl bg-muted/50 p-3">
          <Suspense fallback={<PickerBones />}>
            <PointPicker
              startPoint={location?.point ?? null}
              onChoose={choosePoint}
              isMainAction={isMainAction}
            />
          </Suspense>
        </div>
      )}
      {location && (
        <Button variant="quiet" size="sm" className="self-start" onClick={forget}>
          Olvidar esta ubicación
        </Button>
      )}
    </div>
  );
}
