import { MAX_REPORT_RANGE_DAYS } from './constants';
import { addDays, dayCount, isReportDay, type ReportDay, reportDayOf } from './report-day';

/** The days a report covers, both included (PLAN 8.1). */
export interface ReportRange {
  from: ReportDay;
  to: ReportDay;
}

export type ReportRangeIssue = 'invalidDay' | 'reversed' | 'future' | 'tooLong';

/**
 * What is wrong with a range asked for at `now`, or null: two real days, in order, none after
 * today in Peru, at most `MAX_REPORT_RANGE_DAYS` of them.
 */
export function reportRangeIssue(range: ReportRange, now: Date): ReportRangeIssue | null {
  if (!isReportDay(range.from) || !isReportDay(range.to)) return 'invalidDay';
  if (range.from > range.to) return 'reversed';
  if (range.to > reportDayOf(now)) return 'future';
  return dayCount(range.from, range.to) > MAX_REPORT_RANGE_DAYS ? 'tooLong' : null;
}

/** The last `count` days up to today in Peru, today included: "Hoy" is 1, "7 días" is 7. */
export function lastDays(count: number, now: Date): ReportRange {
  const to = reportDayOf(now);
  return { from: addDays(to, 1 - count), to };
}
