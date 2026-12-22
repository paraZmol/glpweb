import type { GeolocationFailureReason } from '../../lib/geolocation';

/** Why the device did not say where it is, and what to do instead. Never a dead end. */
export const GEOLOCATION_FAILURE_TEXT: Record<GeolocationFailureReason, string> = {
  denied:
    'No tenemos permiso para ver tu ubicación. Puedes darlo en los ajustes de tu navegador, o escribir el punto a mano aquí abajo.',
  unavailable:
    'Tu dispositivo no pudo ubicarte ahora. Revisa que la ubicación esté encendida, o escribe el punto a mano.',
  timeout: 'La ubicación tardó demasiado. Vuelve a intentar, o escribe el punto a mano.',
  unsupported: 'Este navegador no comparte la ubicación. Escribe el punto a mano.',
};

/**
 * The same refusals in the finder of the home (PLAN 4.8), where the address search is right
 * there: they lead to it, never to the coordinates.
 */
export const FINDER_GEOLOCATION_FAILURE_TEXT: Record<GeolocationFailureReason, string> = {
  denied:
    'No tenemos permiso para ver tu ubicación. Escribe tu dirección en el buscador, o da el permiso en los ajustes de tu navegador.',
  unavailable:
    'Tu dispositivo no pudo ubicarte ahora. Escribe tu dirección en el buscador, o revisa que la ubicación esté encendida.',
  timeout:
    'La ubicación tardó demasiado. Escribe tu dirección en el buscador, o vuelve a intentar.',
  unsupported: 'Este navegador no comparte la ubicación. Escribe tu dirección en el buscador.',
};
