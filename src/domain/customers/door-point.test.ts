// PLAN 4.9: the driver at the door of a phone order (security-auditor and legal-compliance,
// 2026-12-21).
import { describe, expect, it } from 'vitest';
import {
  DOOR_POINT_GOOD_ACCURACY_METERS,
  DOOR_POINT_MAX_ACCURACY_METERS,
  DOOR_POINT_WAIT_SECONDS,
  doorReadingQuality,
  doorPointReadyAt,
  doorPointRefusal,
  type DoorPointAttempt,
  readsCustomerCard,
} from './door-point';

const DOOR = { lat: -12.055, lng: -77.0428 };
const PHONE = '900000071';
const NOW = new Date('2026-12-21T15:00:00Z');

const carried = (
  status: 'assigned' | 'onTheWay' | 'arrived' | 'delivered' = 'arrived',
  change: { driverUid?: string; origin?: 'phone' | 'app' } = {},
) => ({
  order: { driverUid: 'driver-a', origin: 'phone' as const, status, ...change },
  contactPhone: PHONE,
});

const AT_THE_DOOR: DoorPointAttempt = {
  driverUid: 'driver-a',
  role: 'driver',
  writable: true,
  carried: carried(),
  phone: PHONE,
  point: DOOR,
  card: { pointAt: null },
  now: NOW,
};

describe('readsCustomerCard', () => {
  const driver = { uid: 'driver-a', role: 'driver' } as const;

  it('lets the office read any card', () => {
    expect(readsCustomerCard({ uid: 'owner-a', role: 'owner' }, PHONE, null)).toBe(true);
  });

  it('lets a driver read the card of the phone of the phone order it carries', () => {
    expect(readsCustomerCard(driver, PHONE, carried('assigned'))).toBe(true);
    expect(readsCustomerCard(driver, PHONE, carried('arrived'))).toBe(true);
  });

  it('refuses a driver once delivered, with the order of another, another phone or none', () => {
    expect(readsCustomerCard(driver, PHONE, carried('delivered'))).toBe(false);
    expect(readsCustomerCard(driver, PHONE, carried('arrived', { driverUid: 'driver-a2' }))).toBe(
      false,
    );
    expect(readsCustomerCard(driver, '900000072', carried())).toBe(false);
    expect(readsCustomerCard(driver, PHONE, null)).toBe(false);
  });

  it('refuses a driver carrying an app order, whose customer typed the phone', () => {
    expect(readsCustomerCard(driver, PHONE, carried('arrived', { origin: 'app' }))).toBe(false);
  });
});

describe('doorPointReadyAt', () => {
  it(`is ${DOOR_POINT_WAIT_SECONDS} s after the stored point, and right away without one`, () => {
    expect(doorPointReadyAt(NOW)).toEqual(new Date('2026-12-21T15:00:30Z'));
    expect(doorPointReadyAt(null)).toBeNull();
  });
});

describe('doorPointRefusal', () => {
  it('lets the driver at the door of the phone order it carries move the point of the card', () => {
    expect(doorPointRefusal(AT_THE_DOOR)).toBeNull();
  });

  it.each([
    ['notAllowed', { role: 'dispatcher' }],
    ['readOnly', { writable: false }],
    ['notYourOrder', { carried: null }],
    ['notYourOrder', { carried: carried('arrived', { driverUid: 'driver-a2' }) }],
    ['appOrder', { carried: carried('arrived', { origin: 'app' }) }],
    ['notArrived', { carried: carried('onTheWay') }],
    ['otherPhone', { phone: '900000072' }],
    ['noCard', { card: null }],
    ['tooSoon', { card: { pointAt: new Date('2026-12-21T14:59:30Z') } }],
    ['invalidPoint', { point: { lat: 0, lng: 181 } }],
  ] as const)('refuses with %s', (reason, change) => {
    expect(doorPointRefusal({ ...AT_THE_DOOR, ...change })).toBe(reason);
  });

  it(`lets it move the point again more than ${DOOR_POINT_WAIT_SECONDS} s later`, () => {
    const card = { pointAt: new Date('2026-12-21T14:59:29Z') };
    expect(doorPointRefusal({ ...AT_THE_DOOR, card })).toBeNull();
  });
});

// PLAN §11 2026-12-22 (field-tester): the accuracy of the reading decides.
describe('doorReadingQuality', () => {
  it.each([
    [null, 'good'],
    [0, 'good'],
    [DOOR_POINT_GOOD_ACCURACY_METERS, 'good'],
    [DOOR_POINT_GOOD_ACCURACY_METERS + 0.1, 'doubtful'],
    [DOOR_POINT_MAX_ACCURACY_METERS, 'doubtful'],
    [DOOR_POINT_MAX_ACCURACY_METERS + 0.1, 'unusable'],
    [500, 'unusable'],
  ] as const)('a reading %s m wide is %s', (accuracy, quality) => {
    expect(doorReadingQuality(accuracy)).toBe(quality);
  });
});
