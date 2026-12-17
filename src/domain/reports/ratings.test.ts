// PLAN 8.1 (pending from 4.6): the average rating of each driver, one decimal.
import { describe, expect, it } from 'vitest';
import { ratingsByDriver } from './ratings';

describe('ratingsByDriver', () => {
  it('averages each driver with one decimal', () => {
    expect(
      ratingsByDriver([
        { driverUid: 'driver-1', score: 5 },
        { driverUid: 'driver-1', score: 4 },
        { driverUid: 'driver-1', score: 4 },
        { driverUid: 'driver-2', score: 3 },
      ]),
    ).toEqual({
      'driver-1': { count: 3, averageScore: 4.3 },
      'driver-2': { count: 1, averageScore: 3 },
    });
  });

  it('is empty without ratings', () => {
    expect(ratingsByDriver([])).toEqual({});
  });
});
