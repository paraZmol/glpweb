import type { ComponentProps } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import type { AddressResults as AddressResultsView } from './address-results';

// The answers of the address search and the map of "Entregar en" (PLAN 4.8) are separate
// downloads, fetched when the person asks for them: the first load of the home has a budget.
// If one does not arrive, a message says so; the next "Buscar" or opening the map tries again.
const SEARCH_UNAVAILABLE =
  'No pudimos abrir el buscador (revisa tu conexión). Toca «Buscar» otra vez cuando tengas señal.';
const MAP_UNAVAILABLE =
  'No pudimos abrir el mapa (revisa tu conexión). Ciérralo y vuelve a abrirlo cuando tengas señal.';

export const AddressResults = lazyWithRetry<ComponentProps<typeof AddressResultsView>>(
  () => import('./address-results').then((module) => ({ default: module.AddressResults })),
  () => <InlineAlert tone="info">{SEARCH_UNAVAILABLE}</InlineAlert>,
);

export const PointPicker = lazyWithRetry(
  () => import('./point-picker'),
  () => <InlineAlert tone="info">{MAP_UNAVAILABLE}</InlineAlert>,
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
