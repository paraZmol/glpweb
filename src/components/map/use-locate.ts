import { useCallback, useState } from 'react';
import type { GeoPoint } from '@/domain/geo/distance';
import { GEOLOCATION_FAILURE_TEXT } from '@/features/location/location-messages';
import { GeolocationFailure, requestCurrentPosition } from '@/lib/geolocation';

export type LocateState = { status: 'idle' | 'locating' } | { status: 'failed'; message: string };

/**
 * "Usar mi ubicación" for the pin: one reading, asked only from the tap that calls `locate`.
 * A refusal or a bad reading becomes a message, never a dead end (the other ways stay open).
 */
export function useLocate(onFound: (point: GeoPoint) => void) {
  const [state, setState] = useState<LocateState>({ status: 'idle' });
  const locate = useCallback(() => {
    setState({ status: 'locating' });
    requestCurrentPosition().then(
      (point) => {
        setState({ status: 'idle' });
        onFound(point);
      },
      (error: unknown) => {
        const reason = error instanceof GeolocationFailure ? error.reason : 'unavailable';
        setState({ status: 'failed', message: GEOLOCATION_FAILURE_TEXT[reason] });
      },
    );
  }, [onFound]);
  return { state, locate };
}
