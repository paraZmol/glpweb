import { describe, expect, it } from 'vitest';
import { planNoticeOf, planSummaryOf } from './status-summary';

const NOW = new Date('2026-10-10T15:00:00Z');
const inDays = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

describe('planSummaryOf', () => {
  it.each([
    [30, 30],
    [1, 1],
    [0.01, 1],
    [12.5, 13],
  ])('counts a trial that ends in %d days as %i days left', (days, daysLeft) => {
    const summary = planSummaryOf({ status: 'trial', trialEndsAt: inDays(days) }, NOW);

    expect(summary).toEqual({ kind: 'trial', daysLeft });
  });

  it.each([0, -1, -400])('reports a trial that ended %d days ago as over', (days) => {
    const summary = planSummaryOf({ status: 'trial', trialEndsAt: inDays(days) }, NOW);

    expect(summary).toEqual({ kind: 'trialOver' });
  });

  it.each(['active', 'pastDue', 'suspended'] as const)(
    'ignores the trial date once the status is %s',
    (status) => {
      expect(planSummaryOf({ status, trialEndsAt: inDays(10) }, NOW)).toEqual({ kind: status });
    },
  );
});

// PLAN 9.3a
describe('planNoticeOf', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const inMs = (ms: number) => new Date(NOW.getTime() + ms);
  const noticeFor = (trialEndsAt: Date) => planNoticeOf({ status: 'trial', trialEndsAt }, NOW);

  it.each([
    ['exactly 7 days', 7 * DAY_MS, 7],
    ['a bit over 6 days', 6 * DAY_MS + 1, 7],
    ['exactly 6 days', 6 * DAY_MS, 6],
    ['one day', DAY_MS, 1],
    ['one millisecond', 1, 1],
  ])('warns that the trial ends soon with %s left', (_case, ms, daysLeft) => {
    expect(noticeFor(inMs(ms))).toEqual({ kind: 'trialEnding', daysLeft, endsAt: inMs(ms) });
  });

  it.each([
    ['7 days and a millisecond', 7 * DAY_MS + 1],
    ['7 days and a second', 7 * DAY_MS + 1000],
    ['30 days', 30 * DAY_MS],
  ])('says nothing with %s left', (_case, ms) => {
    expect(noticeFor(inMs(ms))).toBeNull();
  });

  it.each([
    ['at this instant', 0],
    ['a millisecond ago', -1],
    ['a year ago', -365 * DAY_MS],
  ])('says the trial is over when it ended %s', (_case, ms) => {
    expect(noticeFor(inMs(ms))).toEqual({ kind: 'trialOver' });
  });

  it.each([-1, 0, 3, 30])(
    'depends only on the status outside a trial (trial end in %i days)',
    (days) => {
      const trialEndsAt = inMs(days * DAY_MS);

      expect(planNoticeOf({ status: 'pastDue', trialEndsAt }, NOW)).toEqual({ kind: 'pastDue' });
      expect(planNoticeOf({ status: 'active', trialEndsAt }, NOW)).toBeNull();
      expect(planNoticeOf({ status: 'suspended', trialEndsAt }, NOW)).toBeNull();
    },
  );
});
