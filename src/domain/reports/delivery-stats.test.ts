// PLAN 8.1, security review 2026-12-16: average and median delivery time from fixed-size
// aggregates (sum and 5-minute bands), and punctuality as a whole percent.
import { describe, expect, it } from 'vitest';
import {
  addWait,
  addWaits,
  bandOf,
  deliveryStatsOf,
  emptyWaits,
  onTimePercent,
  WAIT_BANDS,
  type WaitTally,
} from './delivery-stats';

function waitsOf(...minutes: number[]): WaitTally {
  const tally = emptyWaits();
  for (const wait of minutes) addWait(tally, wait);
  return tally;
}

describe('bands', () => {
  it.each([
    [0, 0],
    [4, 0],
    [5, 1],
    [119, 23],
    [120, 24],
    [900, 24],
    [-3, 0],
  ])('puts a wait of %i minutes in band %i', (minutes, band) => {
    expect(bandOf(minutes)).toBe(band);
  });

  it('keeps the same size whatever the number of waits', () => {
    expect(waitsOf(...Array.from({ length: 500 }, (_, i) => i)).bands).toHaveLength(WAIT_BANDS);
  });

  it('adds tallies band by band', () => {
    const into = waitsOf(10);
    addWaits(into, waitsOf(12, 40));
    expect(into.totalMinutes).toBe(62);
    expect(into.bands[2]).toBe(2);
    expect(into.bands[8]).toBe(1);
  });
});

describe('deliveryStatsOf', () => {
  it('takes the middle of the band of the middle wait of an odd count', () => {
    expect(deliveryStatsOf(waitsOf(40, 10, 25), 2).medianMinutes).toBe(28);
  });

  it('averages the bands of the two middle waits of an even count', () => {
    // Bands of 10–14 (12.5) and 20–24 (22.5).
    expect(deliveryStatsOf(waitsOf(10, 12, 21, 90), 2).medianMinutes).toBe(18);
  });

  it('reads the open last band as 120', () => {
    expect(deliveryStatsOf(waitsOf(150, 200, 300), 0).medianMinutes).toBe(120);
  });

  it('averages exactly from the sum, rounded to whole minutes', () => {
    expect(deliveryStatsOf(waitsOf(10, 11), 0).averageMinutes).toBe(11);
  });

  it('counts the deliveries from the bands', () => {
    expect(deliveryStatsOf(waitsOf(5, 6, 7), 3).delivered).toBe(3);
  });

  it('has no times without deliveries', () => {
    expect(deliveryStatsOf(emptyWaits(), 0)).toEqual({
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
