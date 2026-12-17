// PLAN 6.1: positions are read back only when whole; what is written is what the rules accept.
import { describe, expect, it } from 'vitest';
import type { GpsFix } from '../domain/tracking/position';
import {
  locationEntryOf,
  parseDriverLocation,
  parseDriverLocations,
  parseTrackedPosition,
  trackingEntryOf,
} from './position-converters';

const TS = Date.parse('2026-12-16T15:00:00.000Z');
const STORED = {
  lat: -12.05,
  lng: -77.04,
  accuracy: 6,
  heading: 45,
  speed: 3,
  state: 'busy',
  online: true,
  ts: TS,
};
const FIX: GpsFix = {
  point: { lat: -12.05, lng: -77.04 },
  accuracyMeters: 6,
  headingDegrees: null,
  speedMetersPerSecond: null,
};

describe('parseDriverLocation', () => {
  it('reads a stored position', () => {
    expect(parseDriverLocation('driver-a', STORED)).toEqual({
      driverUid: 'driver-a',
      point: { lat: -12.05, lng: -77.04 },
      accuracyMeters: 6,
      headingDegrees: 45,
      speedMetersPerSecond: 3,
      state: 'busy',
      online: true,
      at: new Date(TS),
    });
  });

  it('reads one without heading nor speed', () => {
    const { heading: _h, speed: _s, ...bare } = STORED;
    expect(parseDriverLocation('driver-a', bare)).toMatchObject({
      headingDegrees: null,
      speedMetersPerSecond: null,
    });
  });

  it.each([
    ['only online, left by a late disconnection', { online: false }],
    ['an unknown state', { ...STORED, state: 'offline' }],
    ['a latitude past the pole', { ...STORED, lat: 95 }],
    ['a time that is not a number', { ...STORED, ts: { '.sv': 'timestamp' } }],
    ['nothing', null],
    ['a list', [1, 2]],
  ])('skips %s', (_why, raw) => {
    expect(parseDriverLocation('driver-a', raw)).toBeNull();
  });
});

describe('parseDriverLocations', () => {
  it('reads every whole entry in the order of the uids, skipping the rest', () => {
    const raw = { 'driver-b': STORED, broken: { online: false }, 'driver-a': STORED };
    expect(parseDriverLocations(raw).map((l) => l.driverUid)).toEqual(['driver-a', 'driver-b']);
  });

  it('is empty without entries', () => {
    expect(parseDriverLocations(null)).toEqual([]);
  });
});

describe('parseTrackedPosition', () => {
  it('reads the position under the uid of its driver', () => {
    const { state: _s, ...rest } = STORED;
    expect(parseTrackedPosition('driver-a', rest)?.driverUid).toBe('driver-a');
  });

  it('skips one it cannot read', () => {
    expect(parseTrackedPosition('driver-a', { online: false })).toBeNull();
    expect(parseTrackedPosition('driver-a', null)).toBeNull();
  });
});

describe('what is written', () => {
  it('leaves unknown heading and speed out, and asks the server for the time', () => {
    const entry = locationEntryOf(FIX, 'free');
    expect(Object.keys(entry).sort()).toEqual(['accuracy', 'lat', 'lng', 'online', 'state', 'ts']);
    expect(entry.ts).toEqual({ '.sv': 'timestamp' });
  });

  it('carries heading and speed when known', () => {
    const entry = trackingEntryOf({ ...FIX, headingDegrees: 10, speedMetersPerSecond: 2 });
    expect(entry).toMatchObject({ heading: 10, speed: 2, online: true });
    expect(entry).not.toHaveProperty('state');
    expect(entry).not.toHaveProperty('driverUid');
  });
});
