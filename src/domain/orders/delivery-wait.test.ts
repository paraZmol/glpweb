// PLAN 5.4 (user 2026-12-15): 30 seconds at least between "Ya llegué" and "Entregado".
import { describe, expect, it } from 'vitest';
import { MIN_SECONDS_BEFORE_DELIVERED } from './constants';
import { deliveryWaitSecondsLeft, deliveryWaitStart, isDeliveryTooSoon } from './delivery-wait';

const ARRIVED = new Date('2026-12-15T15:00:00.000Z');
const after = (ms: number) => new Date(ARRIVED.getTime() + ms);

describe('deliveryWaitSecondsLeft', () => {
  it('is the whole wait right at the arrival', () => {
    expect(deliveryWaitSecondsLeft(ARRIVED, ARRIVED)).toBe(MIN_SECONDS_BEFORE_DELIVERED);
  });

  it.each([
    [1, 30],
    [999, 30],
    [1_000, 29],
    [29_001, 1],
    [29_999, 1],
  ])('rounds up: %i ms after the arrival leaves %i s', (ms, left) => {
    expect(deliveryWaitSecondsLeft(ARRIVED, after(ms))).toBe(left);
  });

  it.each([30_000, 30_001, 3_600_000])('is 0 from 30 s on (%i ms)', (ms) => {
    expect(deliveryWaitSecondsLeft(ARRIVED, after(ms))).toBe(0);
  });

  it.each([-5_000, -180_000])('never asks more than the 30 s (device clock %i ms off)', (ms) => {
    expect(deliveryWaitSecondsLeft(ARRIVED, after(ms))).toBe(MIN_SECONDS_BEFORE_DELIVERED);
  });

  it('is 0 for an order with no arrival time', () => {
    expect(deliveryWaitSecondsLeft(null, ARRIVED)).toBe(0);
  });
});

// field-tester (2026-12-16): a phone with the wrong time.
describe('deliveryWaitStart', () => {
  it('is the stored arrival when the screen saw the order after it (reload mid-wait)', () => {
    expect(deliveryWaitStart(ARRIVED, after(10_000), null)).toEqual(ARRIVED);
  });

  it('is the moment the screen saw it when the device clock runs behind the server', () => {
    expect(deliveryWaitStart(ARRIVED, after(-180_000), null)).toEqual(after(-180_000));
  });

  it('starts again from a refusal (a device clock ahead of the server)', () => {
    expect(deliveryWaitStart(ARRIVED, after(180_000), after(181_000))).toEqual(after(181_000));
  });

  it('ignores a refusal older than the start', () => {
    expect(deliveryWaitStart(ARRIVED, after(5_000), after(-1_000))).toEqual(ARRIVED);
  });

  it('is null for an order with no arrival time', () => {
    expect(deliveryWaitStart(null, ARRIVED, ARRIVED)).toBeNull();
  });
});

describe('isDeliveryTooSoon', () => {
  it('waits the 30 s', () => {
    expect(isDeliveryTooSoon(ARRIVED, after(0))).toBe(true);
    expect(isDeliveryTooSoon(ARRIVED, after(29_999))).toBe(true);
    expect(isDeliveryTooSoon(ARRIVED, after(30_000))).toBe(false);
  });

  it('leaves a device clock that reads before the arrival to the server', () => {
    expect(isDeliveryTooSoon(ARRIVED, after(-1))).toBe(false);
  });

  it('is false for an order with no arrival time', () => {
    expect(isDeliveryTooSoon(null, ARRIVED)).toBe(false);
  });
});
