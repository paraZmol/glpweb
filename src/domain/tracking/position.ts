import { type GeoPoint, isValidGeoPoint } from '../geo/distance';
import { FULL_TURN_DEGREES, MAX_ACCURACY_METERS, MAX_SPEED_METERS_PER_SECOND } from './constants';

/**
 * What the driver's map shows about it (rules: `free | busy | paused`): with an order, without
 * one, or on pause (it finishes the order it carries first: carrying wins over the pause).
 */
export const LOCATION_STATES = ['free', 'busy', 'paused'] as const;
export type LocationState = (typeof LOCATION_STATES)[number];

export function isLocationState(value: unknown): value is LocationState {
  return LOCATION_STATES.some((state) => state === value);
}

/** One reading of the device's location, as the browser hands it over. */
export interface GpsFix {
  point: GeoPoint;
  accuracyMeters: number;
  /** Null when the device does not know it (standing still, no compass). */
  headingDegrees: number | null;
  speedMetersPerSecond: number | null;
}

/** `/locations/{d}/{key}/{driverUid}`: the last position of a driver, as stored. */
export interface DriverLocation extends GpsFix {
  driverUid: string;
  state: LocationState;
  /** False once the device disconnected (its last position stays, marked "sin señal"). */
  online: boolean;
  /** When it was written, by the server's clock. */
  at: Date;
}

/** `/orderTracking/{key}/{driverUid}`: the position of the driver carrying one order. */
export type TrackedPosition = Omit<DriverLocation, 'state'>;

// The same shape the rules accept for keys: 20 letters and digits, like an automatic id of
// Firestore (and like the code of an invitation).
const KEY_PATTERN = /^[A-Za-z0-9]{20}$/;

/** A key of the positions of a distributor or of the tracking of an order. */
export function isTrackingKey(value: unknown): value is string {
  return typeof value === 'string' && KEY_PATTERN.test(value);
}

const isIn = (value: number | null, min: number, max: number) =>
  value !== null && Number.isFinite(value) && value >= min && value <= max;

/**
 * The reading as it may be published, or null when it is not good enough: a point outside the
 * globe or an accuracy worse than `MAX_ACCURACY_METERS`. A heading or a speed the browser gives
 * as unknown or out of range is dropped, not the whole reading.
 */
export function publishableFixOf(fix: GpsFix): GpsFix | null {
  if (!isValidGeoPoint(fix.point)) return null;
  if (!isIn(fix.accuracyMeters, 0, MAX_ACCURACY_METERS)) return null;
  const heading = fix.headingDegrees;
  return {
    point: { lat: fix.point.lat, lng: fix.point.lng },
    accuracyMeters: fix.accuracyMeters,
    headingDegrees:
      isIn(heading, 0, FULL_TURN_DEGREES) && heading !== FULL_TURN_DEGREES ? heading : null,
    speedMetersPerSecond: isIn(fix.speedMetersPerSecond, 0, MAX_SPEED_METERS_PER_SECOND)
      ? fix.speedMetersPerSecond
      : null,
  };
}
