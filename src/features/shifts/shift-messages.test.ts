import { describe, expect, it } from 'vitest';
import {
  ShiftChangeError,
  ShiftDecisionError,
  ShiftNotFoundError,
  ShiftNotOpenedError,
  ShiftSettlementError,
} from '../../domain/shifts/errors';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import {
  describeSettlementIssue,
  describeShiftError,
  shiftFieldMessagesOf,
} from './shift-messages';

describe('describeShiftError', () => {
  it.each([
    [new ShiftNotOpenedError('shiftOpen'), /Ya tienes una jornada abierta/],
    [new ShiftDecisionError('notEnoughPlantStock', ['p01']), /En planta no hay/],
    [new ShiftDecisionError('notRequested'), /ya la resolvió otra persona\. Actualizamos la lista/],
    [new ShiftDecisionError('ownShift'), /su propia jornada/],
    [new ShiftNotFoundError(), /ya no está en la lista/],
    [new InvalidInputError([{ field: 'load', code: 'outOfRange' }]), /caben en el vehículo/],
    // Phase 5 (PLAN 5.1, 5.3, 5.5).
    [new ShiftNotOpenedError('helperBusy'), /ya va como ayudante en otra jornada abierta/],
    [new ShiftChangeError('carryingOrder'), /Todavía lleva un pedido/],
    [new ShiftChangeError('notApproved'), /Solo se pausa una jornada en reparto/],
    [new ShiftSettlementError('notOwner'), /Solo el titular liquida/],
    [new ShiftSettlementError('ownShift'), /Nadie liquida su propia jornada/],
    [
      new InvalidInputError([{ field: 'startOdometerKm', code: 'notAbove' }]),
      /^El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo\.$/,
    ],
    [
      new InvalidInputError([{ field: 'endOdometerKm', code: 'notAbove' }]),
      /no puede ser menor que el de salida/,
    ],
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

describe('describeSettlementIssue', () => {
  it.each([
    [{ field: 'note', code: 'required' }, 'Hay una diferencia: cuenta por qué.'],
    [{ field: 'returnedFull.p00', code: 'outOfRange' }, /más balones llenos de los que salieron/],
    [{ field: 'emptiesReceived', code: 'unavailable' }, /productos con los que salió la jornada/],
    [{ field: 'cashReceivedCents', code: 'invalid' }, /céntimos exactos/],
  ] as const)('explains %j', (issue, message) => {
    expect(describeSettlementIssue(issue)).toMatch(message);
  });
});
