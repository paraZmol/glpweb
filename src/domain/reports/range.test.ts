// PLAN 8.1, §11 2026-12-16: a report covers at most 31 days, none after today.
import { describe, expect, it } from 'vitest';
import { MAX_REPORT_RANGE_DAYS } from './constants';
import { lastDays, reportRangeIssue } from './range';

/** 2026-12-16 at 8:00 p. m. in Peru (already the 17th in UTC). */
const NOW = new Date('2026-12-17T01:00:00Z');

describe('reportRangeIssue', () => {
  it('takes today alone', () => {
    expect(reportRangeIssue({ from: '2026-12-16', to: '2026-12-16' }, NOW)).toBeNull();
  });

  it('takes 31 days', () => {
    expect(reportRangeIssue({ from: '2026-11-16', to: '2026-12-16' }, NOW)).toBeNull();
  });

  it('refuses 32 days', () => {
    expect(reportRangeIssue({ from: '2026-11-15', to: '2026-12-16' }, NOW)).toBe('tooLong');
  });

  it('refuses a day after today in Peru, though it is already that day in UTC', () => {
    expect(reportRangeIssue({ from: '2026-12-16', to: '2026-12-17' }, NOW)).toBe('future');
  });

  it('refuses a reversed range', () => {
    expect(reportRangeIssue({ from: '2026-12-10', to: '2026-12-09' }, NOW)).toBe('reversed');
  });

  it.each([
    ['2026-02-30', '2026-12-01'],
    ['2026-12-01', 'hoy'],
  ])('refuses a day that does not exist (%s, %s)', (from, to) => {
    expect(reportRangeIssue({ from, to }, NOW)).toBe('invalidDay');
  });
});

describe('lastDays', () => {
  it('is today for 1', () => {
    expect(lastDays(1, NOW)).toEqual({ from: '2026-12-16', to: '2026-12-16' });
  });

  it('ends today and fits the cap', () => {
    const range = lastDays(MAX_REPORT_RANGE_DAYS, NOW);
    expect(range).toEqual({ from: '2026-11-16', to: '2026-12-16' });
    expect(reportRangeIssue(range, NOW)).toBeNull();
  });
});
