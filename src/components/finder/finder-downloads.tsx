import { lazy } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';

// The answers of the address search and the map of "Entregar en" (PLAN 4.8) are separate
// downloads, fetched when the person asks for them: the first load of the home has a budget.
// If one never arrives (offline before it was cached), a message says so and the other ways stay.
const SEARCH_UNAVAILABLE =
  'No pudimos abrir el buscador (revisa tu conexión). Puedes usar tu ubicación.';
const MAP_UNAVAILABLE =
  'No pudimos abrir el mapa (revisa tu conexión). Puedes usar tu ubicación, o volver a intentarlo con conexión.';

export const AddressResults = lazy(() =>
  import('./address-results').then(
    (module) => ({ default: module.AddressResults }),
    () => ({ default: () => <InlineAlert tone="info">{SEARCH_UNAVAILABLE}</InlineAlert> }),
  ),
);

export const PointPicker = lazy(() =>
  import('./point-picker').catch(() => ({
    default: () => <InlineAlert tone="info">{MAP_UNAVAILABLE}</InlineAlert>,
  })),
);

/** The shape of the map while its code arrives. */
export function MapBones() {
  return (
    <LoadingRegion label="Cargando el mapa" className="flex flex-col gap-3">
      <Bone className="h-60 w-full rounded-lg sm:h-72 lg:h-96" />
      <Bone className="h-12 w-full rounded-full" />
    </LoadingRegion>
  );
}
