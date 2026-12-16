import { describe, expect, it } from 'vitest';
import { ShiftChangeError } from '../../domain/shifts/errors';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { CARRYING_NOTICE } from './driver-shift-copy';
import { endShiftErrorOf, readEndOdometer } from './end-shift-form';

// PLAN 5.5: the arrival odometer of "Terminar jornada".
describe('readEndOdometer', () => {
  it.each([
    ['12067', 12067],
    [' 12 067 ', 12067],
    ['12040', 12040],
  ])('reads %j as %d km', (typed, km) => {
    expect(readEndOdometer(typed, 12040)).toEqual({ ok: true, km });
  });

  it('refuses less than the departure, saying so', () => {
    expect(readEndOdometer('12039', 12040)).toEqual({
      ok: false,
      error: 'El kilometraje de llegada no puede ser menor que el de salida.',
    });
  });

  it.each(['', 'doce', '12.5', '-3'])('refuses %j as not a whole number', (typed) => {
    expect(readEndOdometer(typed, 0)).toEqual({
      ok: false,
      error: 'Escribe el kilometraje de llegada en números enteros.',
    });
  });

  it('refuses more than the cap', () => {
    const read = readEndOdometer('99999999', 0);
    expect(read.ok).toBe(false);
  });
});

describe('endShiftErrorOf', () => {
  it('puts a refused odometer on the field', () => {
    const error = new InvalidInputError([{ field: 'endOdometerKm', code: 'notAbove' }]);
    expect(endShiftErrorOf(error)).toEqual({
      field: 'El kilometraje de llegada no puede ser menor que el de salida.',
    });
  });

  it('says to finish or give back the order still in hand', () => {
    expect(endShiftErrorOf(new ShiftChangeError('carryingOrder'))).toEqual({
      form: CARRYING_NOTICE,
    });
  });

  it('says any other refusal on the form', () => {
    expect(endShiftErrorOf(new ShiftChangeError('notOut')).form).toContain('no está en reparto');
    expect(endShiftErrorOf(new PermissionDeniedError()).form).toBeTruthy();
  });
});
