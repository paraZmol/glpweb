// PLAN 6.1: what a reading must be to be published; the rules accept the same ranges.
import { describe, expect, it } from 'vitest';
import { MAX_ACCURACY_METERS, MAX_SPEED_METERS_PER_SECOND } from './constants';
import { type GpsFix, isLocationState, isTrackingKey, publishableFixOf } from './position';

const FIX: GpsFix = {
  point: { lat: -12.0464, lng: -77.0428 },
  accuracyMeters: 8,
  headingDegrees: 90,
  speedMetersPerSecond: 4.5,
};

describe('publishableFixOf', () => {
  it('keeps a good reading as it is', () => {
    expect(publishableFixOf(FIX)).toEqual(FIX);
  });

  it.each([0, MAX_ACCURACY_METERS])('accepts an accuracy of %i m', (accuracyMeters) => {
    expect(publishableFixOf({ ...FIX, accuracyMeters })).not.toBeNull();
  });

  it.each([MAX_ACCURACY_METERS + 0.1, 500, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'drops a reading with an accuracy of %s m',
    (accuracyMeters) => {
      expect(publishableFixOf({ ...FIX, accuracyMeters })).toBeNull();
    },
  );

  it.each([
    ['latitude past the pole', { lat: 90.1, lng: 0 }],
    ['longitude past the date line', { lat: 0, lng: -180.5 }],
    ['an unknown latitude', { lat: Number.NaN, lng: 0 }],
  ])('drops %s', (_why, point) => {
    expect(publishableFixOf({ ...FIX, point })).toBeNull();
  });

  it.each([null, Number.NaN, -1, 360, 400])('drops a heading of %s but keeps the reading', (h) => {
    expect(publishableFixOf({ ...FIX, headingDegrees: h })).toEqual({
      ...FIX,
      headingDegrees: null,
    });
  });

  it.each([0, 359.9])('keeps a heading of %s', (headingDegrees) => {
    expect(publishableFixOf({ ...FIX, headingDegrees })?.headingDegrees).toBe(headingDegrees);
  });

  it.each([null, Number.NaN, -0.1, MAX_SPEED_METERS_PER_SECOND + 1])(
    'drops a speed of %s but keeps the reading',
    (speedMetersPerSecond) => {
      expect(publishableFixOf({ ...FIX, speedMetersPerSecond })?.speedMetersPerSecond).toBeNull();
    },
  );

  it('copies the point, dropping anything else the browser put in it', () => {
    const point = { lat: 1, lng: 2, altitude: 3 } as GpsFix['point'];
    expect(publishableFixOf({ ...FIX, point })?.point).toEqual({ lat: 1, lng: 2 });
  });
});

describe('isTrackingKey', () => {
  it('accepts 20 letters and digits', () => {
    expect(isTrackingKey('Ab3dEf6hIj9lMn0pQr2t')).toBe(true);
  });

  it.each([
    '',
    'Ab3dEf6hIj9lMn0pQr2',
    'Ab3dEf6hIj9lMn0pQr2tU',
    'Ab3dEf6hIj9lMn0pQr2-',
    'Ab3dEf6hIj9lMn0pQr/t',
    'ñb3dEf6hIj9lMn0pQr2t',
    'Ab3dEf6hIj9lMn0pQr2\n',
  ])('refuses %j', (value) => {
    expect(isTrackingKey(value)).toBe(false);
  });

  it.each([null, undefined, 12345])('refuses %s', (value) => {
    expect(isTrackingKey(value)).toBe(false);
  });
});

describe('isLocationState', () => {
  it.each(['free', 'busy', 'paused'])('knows %s', (state) => {
    expect(isLocationState(state)).toBe(true);
  });

  it.each(['offline', 'Free', '', null])('refuses %j', (state) => {
    expect(isLocationState(state)).toBe(false);
  });
});
