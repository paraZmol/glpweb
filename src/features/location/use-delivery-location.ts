import { useCallback, useState } from 'react';
import type { GeoPoint } from '../../domain/geo/distance';
import {
  GeolocationFailure,
  type GeolocationFailureReason,
  requestCurrentPosition,
} from '../../lib/geolocation';
import {
  forgetLastLocation,
  readLastLocation,
  rememberLastLocation,
  type RememberedLocation,
  roundedPoint,
} from '../../lib/last-location';

export type LocateState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'failed'; reason: GeolocationFailureReason };

export interface DeliveryLocation {
  /** Where the person wants the gas, or null until they say. */
  location: RememberedLocation | null;
  locateState: LocateState;
  /**
   * Asks the device where it is. The browser shows its permission prompt here, so call it only
   * from a button the person tapped. A refusal is not an error of the app: `locateState` says
   * why and the manual way stays open.
   */
  locate: () => void;
  /**
   * Takes the point the person chose: an address found (with its text, `label`), a mark on the
   * map or typed coordinates.
   */
  choosePoint: (point: GeoPoint, label?: string) => void;
  forget: () => void;
}

/**
 * The point the search of distributors works from (PLAN 2.6): the last one used on this device,
 * the device's own position when the person asks for it, or a point the person chose with the
 * address search, the map or typed coordinates (PLAN 4.8). It never asks for the permission by
 * itself and it never sends the point anywhere: the list is filtered in the browser.
 */
export function useDeliveryLocation(): DeliveryLocation {
  const [location, setLocation] = useState<RememberedLocation | null>(() => readLastLocation());
  const [locateState, setLocateState] = useState<LocateState>({ status: 'idle' });

  const use = useCallback((found: RememberedLocation) => {
    // What is searched is what is kept: the point rounded to about a hundred metres (PLAN 2.11).
    const next = { ...found, point: roundedPoint(found.point) };
    rememberLastLocation(next);
    setLocation(next);
    setLocateState({ status: 'idle' });
  }, []);

  const locate = useCallback(() => {
    setLocateState({ status: 'locating' });
    requestCurrentPosition().then(
      (point) => use({ point, source: 'device' }),
      (error: unknown) => {
        const reason = error instanceof GeolocationFailure ? error.reason : 'unavailable';
        setLocateState({ status: 'failed', reason });
      },
    );
  }, [use]);

  const choosePoint = useCallback(
    (point: GeoPoint, label?: string) =>
      use({ point, source: 'manual', ...(label ? { label } : {}) }),
    [use],
  );

  const forget = useCallback(() => {
    forgetLastLocation();
    setLocation(null);
    setLocateState({ status: 'idle' });
  }, []);

  return { location, locateState, locate, choosePoint, forget };
}
