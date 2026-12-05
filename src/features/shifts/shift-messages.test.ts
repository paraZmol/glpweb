import { describe, expect, it } from 'vitest';
import {
  ShiftDecisionError,
  ShiftNotFoundError,
  ShiftNotOpenedError,
} from '../../domain/shifts/errors';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeShiftError, shiftFieldMessagesOf } from './shift-messages';

describe('describeShiftError', () => {
  it.each([
    [new ShiftNotOpenedError('shiftOpen'), /Ya tienes una jornada abierta/],
    [new ShiftDecisionError('notEnoughPlantStock', ['p01']), /En planta no hay/],
    [new ShiftDecisionError('notRequested'), /ya la resolvió otra persona\. Actualizamos la lista/],
    [new ShiftDecisionError('ownShift'), /su propia jornada/],
    [new ShiftNotFoundError(), /ya no está en la lista/],
    [new InvalidInputError([{ field: 'load', code: 'outOfRange' }]), /caben en el vehículo/],
  ])('explains %s', (error, message) => {
    expect(describeShiftError(error)).toMatch(message);
  });

  it('leaves the rest to the common messages', () => {
    expect(describeShiftError(new PermissionDeniedError())).not.toBe('');
  });
});

describe('shiftFieldMessagesOf', () => {
  it('maps each rejected field to its message', () => {
    const error = new InvalidInputError([
      { field: 'vehicleId', code: 'required' },
      { field: 'helperId', code: 'invalid' },
    ]);
    expect(shiftFieldMessagesOf(error)).toEqual({
      vehicleId: 'Elige el vehículo con el que sales.',
      helperId: 'El ayudante solo va con un camión o camioneta de la lista.',
    });
    expect(shiftFieldMessagesOf(new Error('x'))).toEqual({});
  });
});
