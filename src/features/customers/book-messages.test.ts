import { describe, expect, it } from 'vitest';
import { DoorPointError } from '../../domain/customers/door-point';
import { OfflineError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { GeolocationFailure } from '../../lib/geolocation';
import { describeDoorPointError } from './book-messages';

// PLAN 4.9: what the driver reads when the point at the door could not be saved.
describe('describeDoorPointError', () => {
  it.each([
    ['denied', /Permite la ubicación/],
    ['unavailable', /No hay señal de GPS/],
    ['timeout', /tardó demasiado/],
    ['unsupported', /no puede dar la ubicación/],
  ] as const)('explains a GPS that answered %s', (reason, text) => {
    expect(describeDoorPointError(new GeolocationFailure(reason))).toMatch(text);
  });

  it('says from when the point can be saved again', () => {
    expect(describeDoorPointError(new DoorPointError('tooSoon'), '7:01 p. m.')).toMatch(
      /desde las 7:01 p\. m\.$/,
    );
  });

  it('says the card is gone when it was deleted with the driver at the door', () => {
    expect(describeDoorPointError(new DoorPointError('noCard'))).toBe(
      'Esta persona ya no está en la libreta: el punto no se guardó.',
    );
  });

  it('falls back to a general refusal for a reason without its own words', () => {
    expect(describeDoorPointError(new DoorPointError('appOrder'))).toBe(
      'En este pedido no se puede guardar el punto.',
    );
  });

  it('leaves the errors of the data to the shared messages', () => {
    expect(describeDoorPointError(new OfflineError())).toMatch(/Sin conexión/);
    expect(describeDoorPointError(new PermissionDeniedError())).toMatch(/permiso/i);
  });
});
