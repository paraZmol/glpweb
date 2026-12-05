import { type GeoPoint, isValidGeoPoint } from '@/domain/geo/distance';

const DIRECTIONS_BASE = 'https://www.google.com/maps/dir/';
/** Digits kept in a link: about a metre, as much as the pin of an address deserves. */
const LINK_DECIMALS = 6;

/**
 * Link that opens the maps app of the phone with the route to `point` (tracking-pwa §4): built
 * only from the two numbers of the pin, never from text a person typed. It leaves Hornilla and
 * tells the maps app where the order goes, so it is only offered for an order that is the
 * driver's own. Null for coordinates that are not on the globe.
 */
export function directionsHref(point: GeoPoint): string | null {
  if (!isValidGeoPoint(point)) return null;
  const destination = `${point.lat.toFixed(LINK_DECIMALS)},${point.lng.toFixed(LINK_DECIMALS)}`;
  return `${DIRECTIONS_BASE}?api=1&destination=${destination}&travelmode=driving`;
}
