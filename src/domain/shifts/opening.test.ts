// PLAN 5.1 (minimum brought forward on 2026-11-22): the driver opens its shift.
import { describe, expect, it } from 'vitest';
import { MAX_ODOMETER_KM } from './constants';
import { openingRefusal, prepareShiftOpening, type ShiftOpeningInput } from './opening';
import { GONE_HELPER, HELPER, MOTO, RETIRED_VEHICLE, TRUCK } from './test-fixtures';

const FLEET = { vehicles: [MOTO, TRUCK, RETIRED_VEHICLE], helpers: [HELPER, GONE_HELPER] };

const input = (change: Partial<ShiftOpeningInput> = {}): ShiftOpeningInput => ({
  vehicleId: 'v01',
  helperId: 'h00',
  load: { p00: 6, p01: 2, p03: 0 },
  startOdometerKm: 1200,
  ...change,
});

describe('prepareShiftOpening', () => {
  it('copies the vehicle and the helper as they are now and drops the zeros of the load', () => {
    expect(prepareShiftOpening(input(), FLEET)).toEqual({
      ok: true,
      value: {
        vehicle: {
          vehicleId: 'v01',
          kind: 'truck',
          name: 'Camión 1',
          plate: 'DEM-001',
          capacityCylinders: 120,
        },
        helper: { helperId: 'h00', name: 'P. Ayudante' },
        declaredLoad: { p00: 6, p01: 2 },
        startOdometerKm: 1200,
      },
    });
  });

  it('goes without a helper', () => {
    const prepared = prepareShiftOpening(
      input({ vehicleId: 'v00', helperId: null, load: { p00: 3 } }),
      FLEET,
    );
    expect(prepared.ok && prepared.value.helper).toBeNull();
  });

  it.each([
    ['no vehicle', { vehicleId: 'v09' }, 'vehicleId', 'required'],
    [
      'a vehicle switched off',
      { vehicleId: 'v02', helperId: null, load: { p00: 1 } },
      'vehicleId',
      'unavailable',
    ],
    ['a helper nobody added', { helperId: 'h09' }, 'helperId', 'invalid'],
    ['a helper switched off', { helperId: 'h01' }, 'helperId', 'unavailable'],
    [
      'a helper on a motorcycle (the helper goes with the truck)',
      { vehicleId: 'v00', load: { p00: 1 } },
      'helperId',
      'invalid',
    ],
    ['an empty load', { load: { p00: 0 } }, 'load', 'required'],
    ['more than the vehicle carries', { vehicleId: 'v00', helperId: null }, 'load', 'outOfRange'],
    ['half a cylinder', { load: { p00: 0.5 } }, 'load', 'invalid'],
    ['an odometer with decimals', { startOdometerKm: 10.5 }, 'startOdometerKm', 'invalid'],
    ['a negative odometer', { startOdometerKm: -1 }, 'startOdometerKm', 'outOfRange'],
    [
      'an odometer past the cap',
      { startOdometerKm: MAX_ODOMETER_KM + 1 },
      'startOdometerKm',
      'outOfRange',
    ],
  ])('refuses %s', (_case, change, field, code) => {
    expect(prepareShiftOpening(input(change), FLEET)).toEqual({
      ok: false,
      issues: [{ field, code }],
    });
  });
});

describe('openingRefusal (one open shift per driver)', () => {
  const ok = { role: 'driver', writable: true, previous: null } as const;

  it('lets a driver with no shift, or whose last one is over, open one', () => {
    expect(openingRefusal(ok)).toBeNull();
    expect(openingRefusal({ ...ok, previous: { status: 'rejected' } })).toBeNull();
    expect(openingRefusal({ ...ok, previous: { status: 'closed' } })).toBeNull();
  });

  it.each(['requested', 'approved', 'paused', 'closing'] as const)(
    'refuses a second shift while the last one is %s',
    (status) => {
      expect(openingRefusal({ ...ok, previous: { status } })).toBe('shiftOpen');
    },
  );

  it('refuses the office and a read-only distributor', () => {
    expect(openingRefusal({ ...ok, role: 'owner' })).toBe('notDriver');
    expect(openingRefusal({ ...ok, role: 'dispatcher' })).toBe('notDriver');
    expect(openingRefusal({ ...ok, writable: false })).toBe('readOnly');
  });
});

// PLAN 5.1 (user 2026-12-15): a helper is never in two open shifts at once.
describe('openingRefusal (a helper in one open shift)', () => {
  const ok = { role: 'driver', writable: true, previous: null } as const;

  it.each(['requested', 'approved', 'paused', 'closing'] as const)(
    'refuses a helper whose other shift is %s',
    (status) => {
      expect(openingRefusal({ ...ok, helperShift: { status } })).toBe('helperBusy');
    },
  );

  it('takes a helper whose last shift is over, or who never went out', () => {
    expect(openingRefusal({ ...ok, helperShift: { status: 'closed' } })).toBeNull();
    expect(openingRefusal({ ...ok, helperShift: { status: 'rejected' } })).toBeNull();
    expect(openingRefusal({ ...ok, helperShift: null })).toBeNull();
  });

  it("reports the driver's own open shift first", () => {
    expect(
      openingRefusal({
        ...ok,
        previous: { status: 'approved' },
        helperShift: { status: 'paused' },
      }),
    ).toBe('shiftOpen');
  });
});

// PLAN 5.1 (user 2026-12-15): the odometer of a vehicle never goes back.
describe('prepareShiftOpening (the odometer of the vehicle)', () => {
  it('takes the arrival of the last settled shift of the vehicle, or more', () => {
    expect(prepareShiftOpening(input(), { ...FLEET, lastOdometerKm: 1200 }).ok).toBe(true);
    expect(prepareShiftOpening(input(), { ...FLEET, lastOdometerKm: null }).ok).toBe(true);
  });

  it('refuses less than the arrival of the last settled shift of the vehicle', () => {
    expect(prepareShiftOpening(input(), { ...FLEET, lastOdometerKm: 1201 })).toEqual({
      ok: false,
      issues: [{ field: 'startOdometerKm', code: 'notAbove' }],
    });
  });
});
