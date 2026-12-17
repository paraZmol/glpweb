import { serverTimestamp } from 'firebase/database';
import { isValidGeoPoint } from '../domain/geo/distance';
import {
  type DriverLocation,
  type GpsFix,
  isLocationState,
  type LocationState,
  type TrackedPosition,
} from '../domain/tracking/position';

// What Realtime Database stores for a position (firebase/database.rules.json) and back. The
// rules already refuse any other shape; what cannot be read (a node left with only `online`
// by a disconnection that arrived after the node was cleared) is skipped, never shown.

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const numberOrNull = (value: unknown) => (typeof value === 'number' ? value : null);

function readFix(raw: Raw): (GpsFix & { online: boolean; at: Date }) | null {
  const { lat, lng, accuracy, online, ts } = raw;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (typeof accuracy !== 'number' || typeof online !== 'boolean' || typeof ts !== 'number') {
    return null;
  }
  const point = { lat, lng };
  if (!isValidGeoPoint(point)) return null;
  return {
    point,
    accuracyMeters: accuracy,
    headingDegrees: numberOrNull(raw.heading),
    speedMetersPerSecond: numberOrNull(raw.speed),
    online,
    at: new Date(ts),
  };
}

/** One entry of `/locations/{d}/{key}`, or null when it cannot be read. */
export function parseDriverLocation(driverUid: string, raw: unknown): DriverLocation | null {
  if (!isRecord(raw) || !isLocationState(raw.state)) return null;
  const fix = readFix(raw);
  return fix && { driverUid, state: raw.state, ...fix };
}

/** Every readable entry under a key, in the order of their uids. */
export function parseDriverLocations(raw: unknown): DriverLocation[] {
  if (!isRecord(raw)) return [];
  return Object.keys(raw)
    .sort()
    .map((uid) => parseDriverLocation(uid, raw[uid]))
    .filter((location): location is DriverLocation => location !== null);
}

/** `/orderTracking/{key}`, or null when there is none or it cannot be read. */
export function parseTrackedPosition(raw: unknown): TrackedPosition | null {
  if (!isRecord(raw) || typeof raw.driverUid !== 'string') return null;
  const fix = readFix(raw);
  return fix && { driverUid: raw.driverUid, ...fix };
}

/** The fields of a fix as stored: heading and speed only when known. */
function fixFields(fix: GpsFix): Raw {
  return {
    lat: fix.point.lat,
    lng: fix.point.lng,
    accuracy: fix.accuracyMeters,
    ...(fix.headingDegrees === null ? {} : { heading: fix.headingDegrees }),
    ...(fix.speedMetersPerSecond === null ? {} : { speed: fix.speedMetersPerSecond }),
    online: true,
    ts: serverTimestamp(),
  };
}

/** A position of `/locations` as the rules accept it, stamped by the server. */
export function locationEntryOf(fix: GpsFix, state: LocationState): Raw {
  return { ...fixFields(fix), state };
}

/** The tracking of an order as the rules accept it: the position and who writes it. */
export function trackingEntryOf(fix: GpsFix, driverUid: string): Raw {
  return { ...fixFields(fix), driverUid };
}
