import { type GeoPoint, isValidGeoPoint } from '@/domain/geo/distance';

const GOOGLE_DIRECTIONS = 'https://www.google.com/maps/dir/';
/** Digits kept in a link: about a metre, as much as the pin of an address deserves. */
const LINK_DECIMALS = 6;

/**
 * Android hands a `geo:` link to the maps app the person chose (Google Maps, OsmAnd, Waze…).
 * iPhone and computers have no such link, so they keep the Google Maps route (PLAN §11,
 * 2026-12-05).
 */
export function opensGeoLinks(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent);
}

/**
 * Link that opens a maps app with the route to `point` (tracking-pwa §4): built only from the two
 * numbers of the pin, never from text a person typed. It leaves Hornilla and tells the maps app
 * where the order goes, so it is only offered for an order that is the driver's own. Null for
 * coordinates that are not on the globe.
 */
export function directionsHref(point: GeoPoint, geoLink: boolean): string | null {
  if (!isValidGeoPoint(point)) return null;
  const destination = `${point.lat.toFixed(LINK_DECIMALS)},${point.lng.toFixed(LINK_DECIMALS)}`;
  if (geoLink) return `geo:${destination}?q=${destination}`;
  return `${GOOGLE_DIRECTIONS}?api=1&destination=${destination}&travelmode=driving`;
}

/** What this device opens: decided by the browser it runs in, never by stored data. */
export function directionsHrefHere(point: GeoPoint): string | null {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return directionsHref(point, opensGeoLinks(userAgent));
}
