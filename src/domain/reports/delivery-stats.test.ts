// PLAN 8.1: average and median delivery time, and punctuality as a whole percent.
import { describe, expect, it } from 'vitest';
import { deliveryStatsOf, onTimePercent } from './delivery-stats';

describe('deliveryStatsOf', () => {
  it('takes the middle wait of an odd count, unsorted', () => {
    expect(deliveryStatsOf([40, 10, 25], 2).medianMinutes).toBe(25);
  });

  it('rounds the mean of the two middle waits of an even count', () => {
    expect(deliveryStatsOf([10, 21, 30, 90], 2).medianMinutes).toBe(26);
  });

  it('rounds the average to whole minutes', () => {
    expect(deliveryStatsOf([10, 11], 0).averageMinutes).toBe(11);
  });

  it('has no times without deliveries', () => {
    expect(deliveryStatsOf([], 0)).toEqual({
      delivered: 0,
      onTime: 0,
      averageMinutes: null,
      medianMinutes: null,
    });
  });
});

describe('onTimePercent', () => {
  it.each([
    [3, 2, 67],
    [3, 3, 100],
    [3, 0, 0],
  ])('of %i deliveries with %i on time is %i %%', (deliveredCount, onTime, percent) => {
    expect(onTimePercent({ delivered: deliveredCount, onTime })).toBe(percent);
  });

  it('is null without deliveries', () => {
    expect(onTimePercent({ delivered: 0, onTime: 0 })).toBeNull();
  });
});
