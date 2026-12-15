import type { GeoPoint } from '@/domain/geo/distance';

/** What a screen needs from a map: a pin the person can place, nothing about who draws it. */
export interface PinMapOptions {
  container: HTMLElement;
  center: GeoPoint;
  zoom: number;
  /** The pin to start with, or null while there is none. */
  pin: GeoPoint | null;
  /** The person tapped the map or dropped the pin: always a point inside the globe. */
  onPick: (point: GeoPoint) => void;
  /** Called once when the base map cannot draw its pictures (no network, service down). */
  onTilesFailed?: () => void;
  /** Accessible name of the pin. */
  pinLabel: string;
}

export interface PinMapHandle {
  /** Puts the pin at `point` (or removes it) and brings it into view. Never calls `onPick`. */
  setPin: (point: GeoPoint | null) => void;
  /** Frees everything the map holds; call it when the screen goes away. */
  destroy: () => void;
}

/** The map of the app. Screens never import the library behind it (tracking-pwa §6). */
export interface MapProvider {
  mountPinMap: (options: PinMapOptions) => PinMapHandle;
}

export type MapProviderLoader = () => Promise<MapProvider>;

/** The real map is a separate chunk: it downloads only when a screen asks for it. */
const realProvider: MapProviderLoader = () =>
  import('./leaflet-provider').then((module) => module.leafletProvider);

let loader: MapProviderLoader = realProvider;

export const loadMapProvider: MapProviderLoader = () => loader();

/** For tests: replaces the map with a fake one. Call with no argument to restore the real one. */
export function setMapProviderForTests(replacement?: MapProviderLoader): void {
  loader = replacement ?? realProvider;
}
