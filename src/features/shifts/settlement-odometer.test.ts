import { describe, expect, it } from 'vitest';
import { MAX_SHIFT_KM } from '../../domain/shifts/constants';
import {
  odometerCorrections,
  odometerDraftOf,
  parseKm,
  readOdometers,
} from './settlement-odometer';

// PLAN §11, 2026-12-15 and 2026-12-16: at the settlement the owner may correct the departure and
// the arrival odometers; only what changed is sent, and the same rules as the repository judge it.

const SHIFT = { startOdometerKm: 1200, endOdometerKm: 1227 };
const read = (startKm: string, endKm: string, lastKm: number | null = null) =>
  readOdometers({ startKm, endKm }, SHIFT, lastKm);

describe('the odometers of the settlement', () => {
  it('start with what the driver declared, and send nothing when kept', () => {
    const draft = odometerDraftOf(SHIFT);
    const reading = readOdometers(draft, SHIFT, null);

    expect(draft).toEqual({ startKm: '1200', endKm: '1227' });
    expect(reading).toMatchObject({ isValid: true, runKm: 27, changes: {} });
    expect(reading.isStartChanged || reading.isEndChanged).toBe(false);
  });

  it('send only a corrected arrival', () => {
    const reading = read('1200', '1230');

    expect(reading).toMatchObject({ isValid: true, isEndChanged: true, runKm: 30 });
    expect(reading.changes).toEqual({ endOdometerKm: 1230 });
  });

  it('refuse an arrival over the trip cap, saying the cap', () => {
    const reading = read('1200', String(1201 + MAX_SHIFT_KM));

    expect(reading.isValid).toBe(false);
    expect(reading.endError).toBe(
      'Una jornada no puede sumar más de 1,000 km: revisa el kilometraje de llegada.',
    );
    expect(read('1200', String(1200 + MAX_SHIFT_KM)).isValid).toBe(true);
  });

  it('refuse an arrival below the departure', () => {
    expect(read('1200', '1199').endError).toBe(
      'El kilometraje de llegada no puede ser menor que el de salida.',
    );
  });

  it("refuse a corrected departure below the vehicle's last arrival, naming its km", () => {
    const reading = read('1100', '1227', 1150);

    expect(reading.startError).toBe(
      'El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo (1,150 km).',
    );
    expect(reading.endError).toBeUndefined();
    expect(reading.isValid).toBe(false);
  });

  it('keep a declared departure even below the last arrival: it is not judged again', () => {
    expect(read('1200', '1227', 5000).isValid).toBe(true);
  });

  it('judge the arrival against the corrected departure, and send both', () => {
    const reading = read('1220', '1227', 1210);

    expect(reading).toMatchObject({ isValid: true, runKm: 7 });
    expect(reading.changes).toEqual({ startOdometerKm: 1220 });
    expect(read('1230', '1227').endError).toMatch(/menor que el de salida/);
  });

  it.each([
    ['', '1227', 'startError', 'Escribe el kilometraje de salida.'],
    ['1200', '', 'endError', 'Escribe el kilometraje de llegada.'],
    ['12.5', '1227', 'startError', 'Escribe el kilometraje en números enteros.'],
    ['1200', '1,230', 'endError', 'Escribe el kilometraje de llegada en números enteros.'],
  ] as const)('refuse "%s" → "%s" (%s)', (startKm, endKm, field, message) => {
    expect(read(startKm, endKm)[field]).toBe(message);
  });

  it('read whole km, ignoring spaces', () => {
    expect(parseKm(' 1 230 ')).toBe(1230);
    expect(parseKm('-3')).toBeNull();
  });
});

describe('odometerCorrections', () => {
  const settled = {
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    declaredEndOdometerKm: 11_227,
    endOdometerKm: 1227,
  };

  it('lists only what the owner changed, departure first', () => {
    expect(odometerCorrections(settled)).toEqual([
      { label: 'Llegada', declaredKm: 11_227, finalKm: 1227 },
    ]);
    expect(
      odometerCorrections({ ...settled, startOdometerKm: 1100 }).map((one) => one.label),
    ).toEqual(['Salida', 'Llegada']);
  });

  it('lists nothing when kept, or for a settlement older than the corrections', () => {
    expect(odometerCorrections({ ...settled, endOdometerKm: 11_227 })).toEqual([]);
    expect(
      odometerCorrections({
        declaredStartOdometerKm: null,
        startOdometerKm: null,
        declaredEndOdometerKm: null,
        endOdometerKm: null,
      }),
    ).toEqual([]);
  });
});
