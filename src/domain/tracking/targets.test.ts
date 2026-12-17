// PLAN 6.1 and the criterion of phase 6: a customer never sees a driver who does not carry its
// order; the office draws only its own drivers.
import { describe, expect, it } from 'vitest';
import type { OrderStatus } from '../orders/status';
import { ORDER_STATUSES, WITH_DRIVER } from '../orders/status';
import { SHIFT_STATUSES, type ShiftStatus } from '../shifts/status';
import type { DriverLocation, TrackedPosition } from './position';
import { locationStateOf, shownTracking, trackingKeyToPublish, visibleLocations } from './targets';

const ME = 'driver-a';
const KEY = 'Ab3dEf6hIj9lMn0pQr2t';
const carried = (status: OrderStatus, driverUid: string | null = ME) => ({ status, driverUid });
const NOT_WITH_DRIVER = ORDER_STATUSES.filter(
  (s) => !(WITH_DRIVER as readonly string[]).includes(s),
);

const POSITION: TrackedPosition = {
  driverUid: ME,
  point: { lat: -12.05, lng: -77.04 },
  accuracyMeters: 5,
  headingDegrees: null,
  speedMetersPerSecond: null,
  online: true,
  at: new Date('2026-12-16T15:00:00.000Z'),
};

describe('locationStateOf', () => {
  it.each(WITH_DRIVER)('is busy while carrying an order %s, approved or paused', (status) => {
    expect(locationStateOf('approved', carried(status), ME)).toBe('busy');
    expect(locationStateOf('paused', carried(status), ME)).toBe('busy');
  });

  it('is free on an approved shift without an order', () => {
    expect(locationStateOf('approved', null, ME)).toBe('free');
    expect(locationStateOf('approved', carried('delivered'), ME)).toBe('free');
    expect(locationStateOf('approved', carried('assigned', 'driver-b'), ME)).toBe('free');
  });

  it('is paused on a paused shift without an order', () => {
    expect(locationStateOf('paused', null, ME)).toBe('paused');
  });

  const NOT_OUT = SHIFT_STATUSES.filter(
    (s): s is ShiftStatus => s !== 'approved' && s !== 'paused',
  );
  it.each([...NOT_OUT, null])('publishes nothing with a shift %s', (status) => {
    expect(locationStateOf(status, carried('onTheWay'), ME)).toBeNull();
  });
});

describe('trackingKeyToPublish', () => {
  it.each(WITH_DRIVER)('is the key of the order it carries (%s)', (status) => {
    expect(trackingKeyToPublish(carried(status), { trackingKey: KEY }, ME)).toBe(KEY);
  });

  it.each(NOT_WITH_DRIVER)('is null once the order is %s', (status) => {
    expect(trackingKeyToPublish(carried(status), { trackingKey: KEY }, ME)).toBeNull();
  });

  it('is null for an order of another driver, without contact or without key', () => {
    expect(trackingKeyToPublish(carried('assigned', 'driver-b'), { trackingKey: KEY }, ME)).toBe(
      null,
    );
    expect(trackingKeyToPublish(carried('assigned'), null, ME)).toBeNull();
    expect(trackingKeyToPublish(carried('assigned'), { trackingKey: null }, ME)).toBeNull();
    expect(trackingKeyToPublish(null, { trackingKey: KEY }, ME)).toBeNull();
  });
});

describe('shownTracking — phase 6 criterion', () => {
  it.each(WITH_DRIVER)('shows the driver the order names while it is %s', (status) => {
    expect(shownTracking(POSITION, carried(status))).toBe(POSITION);
  });

  it('never shows a driver the order does not name (reassigned, or written by someone else)', () => {
    expect(shownTracking(POSITION, carried('onTheWay', 'driver-b'))).toBeNull();
    expect(shownTracking({ ...POSITION, driverUid: 'customer' }, carried('onTheWay'))).toBeNull();
  });

  it.each(NOT_WITH_DRIVER)('shows nothing once the order is %s', (status) => {
    expect(shownTracking(POSITION, carried(status))).toBeNull();
  });

  it('shows nothing for an order without driver or without position', () => {
    expect(shownTracking(POSITION, carried('pending', null))).toBeNull();
    expect(shownTracking(null, carried('onTheWay'))).toBeNull();
  });
});

describe('visibleLocations', () => {
  const at = (driverUid: string): DriverLocation => ({ ...POSITION, driverUid, state: 'free' });

  it('keeps only the drivers the office knows, in their order', () => {
    const all = [at('driver-b'), at('stranger'), at(ME)];
    expect(visibleLocations(all, new Set([ME, 'driver-b'])).map((l) => l.driverUid)).toEqual([
      'driver-b',
      ME,
    ]);
  });

  it('is empty when it knows nobody', () => {
    expect(visibleLocations([at(ME)], new Set())).toEqual([]);
  });
});
