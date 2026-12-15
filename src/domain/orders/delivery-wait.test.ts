// PLAN 5.4 (user 2026-12-15): 30 seconds at least between "Ya llegué" and "Entregado".
import { describe, expect, it } from 'vitest';
import { MIN_SECONDS_BEFORE_DELIVERED } from './constants';
import { deliveryWaitSecondsLeft, mayMarkDelivered } from './delivery-wait';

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

  it('adds the gap when the device clock reads before the arrival', () => {
    expect(deliveryWaitSecondsLeft(ARRIVED, after(-5_000))).toBe(MIN_SECONDS_BEFORE_DELIVERED + 5);
  });

  it('is 0 for an order with no arrival time', () => {
    expect(deliveryWaitSecondsLeft(null, ARRIVED)).toBe(0);
  });
});

describe('mayMarkDelivered', () => {
  it('waits the 30 s', () => {
    expect(mayMarkDelivered(ARRIVED, after(29_999))).toBe(false);
    expect(mayMarkDelivered(ARRIVED, after(30_000))).toBe(true);
  });
});
