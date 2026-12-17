// PLAN 8.1, §11 2026-12-16: the day of a report is a calendar day in Peru (UTC−5).
import { describe, expect, it } from 'vitest';
import { MAX_REPORT_RANGE_DAYS } from './constants';
import {
  addDays,
  dayCount,
  dayEndOf,
  daysOf,
  dayStartOf,
  hasDayEnded,
  isReportDay,
  reportDayOf,
  spreadsheetDateTime,
} from './report-day';

describe('isReportDay', () => {
  it.each(['2026-12-16', '2028-02-29', '2026-01-31'])('accepts %s', (day) => {
    expect(isReportDay(day)).toBe(true);
  });

  it.each([
    '2026-02-30',
    '2027-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-1-01',
    '26-12-16',
    '2026-12-16T00:00',
    ' 2026-12-16',
    '1999-12-31',
    '',
    20261216,
    null,
  ])('refuses %s', (day) => {
    expect(isReportDay(day)).toBe(false);
  });
});

describe('reportDayOf', () => {
  it('is still the previous day before 05:00 UTC', () => {
    expect(reportDayOf(new Date('2026-12-17T04:59:59Z'))).toBe('2026-12-16');
  });

  it('turns at midnight in Peru', () => {
    expect(reportDayOf(new Date('2026-12-17T05:00:00Z'))).toBe('2026-12-17');
  });

  it('crosses the year in Peru, not in UTC', () => {
    expect(reportDayOf(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
});

describe('bounds of a day', () => {
  it('starts at midnight in Peru', () => {
    expect(dayStartOf('2026-12-16').toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });

  it('ends where the next one starts', () => {
    expect(dayEndOf('2026-12-31').toISOString()).toBe('2027-01-01T05:00:00.000Z');
  });

  it('is over only after its end', () => {
    expect(hasDayEnded('2026-12-16', new Date('2026-12-17T05:00:00Z'))).toBe(false);
    expect(hasDayEnded('2026-12-16', new Date('2026-12-17T05:00:00.001Z'))).toBe(true);
  });
});

describe('walking days', () => {
  it('adds and takes days across months and leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('counts both ends', () => {
    expect(dayCount('2026-12-01', '2026-12-31')).toBe(31);
    expect(dayCount('2026-12-02', '2026-12-01')).toBe(0);
  });

  it('lists the days of a range in order', () => {
    expect(daysOf('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('lists nothing for a reversed range and never more than the cap', () => {
    expect(daysOf('2026-12-02', '2026-12-01')).toEqual([]);
    expect(daysOf('2026-01-01', '2026-12-31')).toHaveLength(MAX_REPORT_RANGE_DAYS);
  });
});

describe('spreadsheetDateTime', () => {
  it('writes the time of Peru in 24 hours', () => {
    expect(spreadsheetDateTime(new Date('2026-12-17T01:05:00Z'))).toBe('2026-12-16 20:05');
  });
});
