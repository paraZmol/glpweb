import { describe, expect, it } from 'vitest';
import type { Helper } from '../../domain/staff/helper';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import type { Vehicle } from '../../domain/vehicles/vehicle';
import {
  emptyShiftForm,
  readShiftForm,
  shiftFormErrorsOf,
  typedCylinders,
  typedProducts,
} from './shift-form';

const AT = new Date('2026-11-20T17:00:00Z');
const vehicle = (patch: Partial<Vehicle>): Vehicle => ({
  id: 'v00',
  kind: 'motorcycle',
  name: 'Moto roja',
  plate: null,
  capacityCylinders: 3,
  active: true,
  createdAt: AT,
  updatedAt: AT,
  ...patch,
});
const helper: Helper = {
  id: 'h00',
  name: 'P. Ayudante',
  active: true,
  createdAt: AT,
  updatedAt: AT,
};
const FLEET = {
  vehicles: [vehicle({}), vehicle({ id: 'v01', kind: 'truck', capacityCylinders: 120 })],
  helpers: [helper],
};

describe('readShiftForm', () => {
  it('reads a complete form into the input of the domain', () => {
    const read = readShiftForm(
      { vehicleId: 'v00', helperId: null, load: { p00: '2', p01: '' }, odometer: '48210' },
      FLEET,
    );
    expect(read).toEqual({
      ok: true,
      input: {
        vehicleId: 'v00',
        helperId: null,
        load: { p00: 2, p01: 0 },
        startOdometerKm: 48_210,
      },
    });
  });

  it('says every missing piece at once, each in its own field', () => {
    const read = readShiftForm(emptyShiftForm(), FLEET);
    expect(read.ok).toBe(false);
    expect(read.ok === false && Object.keys(read.errors).sort()).toEqual([
      'startOdometerKm',
      'vehicleId',
    ]);
  });

  it('refuses more cylinders than the vehicle carries', () => {
    const read = readShiftForm(
      { vehicleId: 'v00', helperId: null, load: { p00: '4' }, odometer: '10' },
      FLEET,
    );
    expect(read.ok === false && read.errors.load).toMatch(/caben en el vehículo/);
  });

  it('only lets a truck take a helper', () => {
    const onMoto = readShiftForm(
      { vehicleId: 'v00', helperId: 'h00', load: { p00: '1' }, odometer: '10' },
      FLEET,
    );
    expect(onMoto.ok === false && onMoto.errors.helperId).toMatch(/camión/);
    const onTruck = readShiftForm(
      { vehicleId: 'v01', helperId: 'h00', load: { p00: '1' }, odometer: '10' },
      FLEET,
    );
    expect(onTruck.ok).toBe(true);
  });

  it.each(['1.5', '-3', 'abc', '1e3'])('refuses "%s" as odometer', (odometer) => {
    const read = readShiftForm(
      { vehicleId: 'v00', helperId: null, load: { p00: '1' }, odometer },
      FLEET,
    );
    expect(read.ok === false && read.errors.startOdometerKm).toMatch(/kilometraje/);
  });

  // PLAN 5.1, avisos-pedidos §9.6: the vehicle's last settled arrival, named with its km.
  it("refuses a departure below the vehicle's last arrival, saying which km", () => {
    const form = { vehicleId: 'v00', helperId: null, load: { p00: '1' }, odometer: '1499' };

    const below = readShiftForm(form, FLEET, 1500);

    expect(below.ok === false && below.errors.startOdometerKm).toBe(
      'El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo (1,500 km).',
    );
    expect(readShiftForm({ ...form, odometer: '1500' }, FLEET, 1500).ok).toBe(true);
    expect(readShiftForm(form, FLEET, null).ok).toBe(true);
  });

  it('refuses a load of more than six products', () => {
    const load = Object.fromEntries(
      ['p00', 'p01', 'p02', 'p03', 'p04', 'p05', 'p06'].map((id) => [id, '1']),
    );
    const read = readShiftForm({ vehicleId: 'v01', helperId: null, load, odometer: '1' }, FLEET);
    expect(read.ok === false && read.errors.load).toMatch(/hasta 6 productos/);
  });
});

describe('what a rejected write says', () => {
  it('paints each field of the domain and sends the rest to the form', () => {
    const error = new InvalidInputError([{ field: 'vehicleId', code: 'unavailable' }]);
    expect(shiftFormErrorsOf(error)).toEqual({
      vehicleId: 'Ese vehículo no está en uso. Elige otro.',
    });
    expect(shiftFormErrorsOf(new PermissionDeniedError()).form).toBeTruthy();
  });

  it("names the vehicle's last km when the repository finds the departure below it", () => {
    const error = new InvalidInputError([{ field: 'startOdometerKm', code: 'notAbove' }]);

    expect(shiftFormErrorsOf(error, 12_345).startOdometerKm).toMatch(/\(12,345 km\)\.$/);
    expect(shiftFormErrorsOf(error).startOdometerKm).toMatch(/de este vehículo\.$/);
  });
});

describe('what is typed so far', () => {
  it('counts cylinders and products, ignoring what is not a number', () => {
    const load = { p00: '10', p01: '', p02: 'x', p03: '5' };
    expect(typedCylinders(load)).toBe(15);
    expect(typedProducts(load)).toBe(2);
  });
});
