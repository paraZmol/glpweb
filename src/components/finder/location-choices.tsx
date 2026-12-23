import { LocateFixed, Map as MapIcon } from 'lucide-react';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { FINDER_GEOLOCATION_FAILURE_TEXT } from '@/features/location/location-messages';
import type { AddressLookup } from '@/features/location/use-address-lookup';
import type { DeliveryLocation } from '@/features/location/use-delivery-location';
import { ICON_STROKE } from '@/lib/icons';
import { useDelayedFlag } from '@/lib/use-delayed-flag';
import { AddressQuestion } from './address-question';
import { AddressResults, MapBones, PointPicker } from './finder-downloads';

// Said BEFORE the browser asks for the permission (tracking-pwa §1).
const WHY =
  'Tu ubicación se usa solo para ver qué distribuidoras llegan hasta ti. Queda en este dispositivo, no en tu cuenta.';

const LOCATING = 'Buscando tu ubicación…';

type LocationChoicesProps = {
  delivery: DeliveryLocation;
  lookup: AddressLookup;
  isMainAction: boolean;
  /** Opened by "Cambiar": the focus goes to the address box. */
  focusOnOpen: boolean;
};

/**
 * The ways of giving the point of "Entregar en" (PLAN 2.6, 4.8): first the address, for whoever
 * does not use the GPS; then the device's position; then the map, with the typed coordinates as
 * the last resort inside it.
 */
export function LocationChoices({
  delivery,
  lookup,
  isMainAction,
  focusOnOpen,
}: LocationChoicesProps) {
  const { location, locateState, locate, choosePoint, forget } = delivery;
  const whyId = useId();
  const mapId = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [isMapOpen, setMapOpen] = useState(false);
  const [openedWith] = useState(lookup.state);
  // The search as it was at the last "Usar mi ubicación": only the newer of the two failures says
  // what to do, never both (the search's one offers the GPS that has just been refused).
  const [searchAtLocate, setSearchAtLocate] = useState(lookup.state);
  const locateNow = () => {
    setSearchAtLocate(lookup.state);
    locate();
  };
  const isSearchNewer = lookup.state !== searchAtLocate;
  const isLocating = locateState.status === 'locating';
  const hasFailed =
    locateState.status === 'failed' && !(isSearchNewer && lookup.state.status === 'failed');
  // The 300 ms rule: a fast answer never flashes "Buscando…"; a slow one says it is working.
  const showsSearching = useDelayedFlag(isLocating);

  const mapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOnOpen) fieldRef.current?.focus();
  }, [focusOnOpen]);
  // Opened from the "nothing found" message, the map may start below the fold.
  useEffect(() => {
    if (isMapOpen) mapRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isMapOpen]);
  // A refused permission sends the person to the address box, the way that needs no GPS.
  useEffect(() => {
    if (hasFailed) fieldRef.current?.focus();
  }, [hasFailed]);

  return (
    <div className="mt-4 flex flex-col gap-4 border-t pt-4">
      <AddressQuestion lookup={lookup} isMainAction={isMainAction} fieldRef={fieldRef} />
      {lookup.state.status !== 'idle' && !(hasFailed && lookup.state.status === 'failed') && (
        <Suspense fallback={null}>
          <AddressResults
            state={lookup.state}
            openedWith={openedWith}
            {...(location?.label ? { chosenLabel: location.label } : {})}
            onChoose={(match) => choosePoint(match.point, match.label)}
            onRetry={() => lookup.search(lookup.query)}
            onLocate={locateNow}
            onOpenMap={() => setMapOpen(true)}
          />
        </Suspense>
      )}
      <div className="flex flex-col gap-3 border-t pt-4">
        <p id={whyId} className="text-sm text-muted-foreground">
          {WHY}
        </p>
        {hasFailed && (
          <InlineAlert tone="info">
            {FINDER_GEOLOCATION_FAILURE_TEXT[locateState.reason]}
          </InlineAlert>
        )}
        <div className="flex flex-col gap-1">
          <Button
            variant="line"
            aria-describedby={whyId}
            loading={showsSearching}
            loadingLabel={LOCATING}
            onClick={isLocating ? undefined : locateNow}
          >
            <LocateFixed aria-hidden="true" strokeWidth={ICON_STROKE} />
            Usar mi ubicación
          </Button>
          {/* The ring alone says nothing: the search of the GPS can take seconds. */}
          <p role="status" className="text-center text-sm font-semibold">
            {showsSearching ? LOCATING : ''}
          </p>
        </div>
        <Button
          variant="quiet"
          className="self-start px-2"
          aria-expanded={isMapOpen}
          aria-controls={isMapOpen ? mapId : undefined}
          onClick={() => setMapOpen(!isMapOpen)}
        >
          <MapIcon aria-hidden="true" strokeWidth={ICON_STROKE} />
          Marcar en el mapa
        </Button>
      </div>
      {isMapOpen && (
        <div id={mapId} ref={mapRef} className="rounded-xl bg-muted/50 p-3">
          <Suspense fallback={<MapBones />}>
            <PointPicker
              startPoint={location?.point ?? null}
              onChoose={(point) => choosePoint(point)}
            />
          </Suspense>
        </div>
      )}
      {location && (
        <Button variant="quiet" className="self-start px-2" onClick={forget}>
          Olvidar esta ubicación
        </Button>
      )}
    </div>
  );
}
