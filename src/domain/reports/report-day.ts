import { MAX_REPORT_RANGE_DAYS, REPORT_UTC_OFFSET_MINUTES } from './constants';

// The day of the reports (PLAN §11, 2026-12-16): a calendar day in Peru, written `AAAA-MM-DD`.
// An order belongs to the day of its `createdAt`. Nothing here reads a clock: `now` comes in.

/** A calendar day in Peru, `2026-12-16`. Also the id of its stored summaries. */
export type ReportDay = string;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
const OFFSET_MS = REPORT_UTC_OFFSET_MINUTES * MS_PER_MINUTE;
/** Same pattern as isReportDay() in firebase/firestore.rules. */
const DAY_PATTERN = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DATE_LENGTH = 10;
const TIME_START = 11;
const TIME_END = 16;

/** Peru's wall clock of `instant`, as an ISO text: `2026-12-16T15:30:00.000Z` means 3:30 p. m. */
const wallClockOf = (instant: Date) => new Date(instant.getTime() + OFFSET_MS).toISOString();

/** A real day of the calendar in the shape `AAAA-MM-DD` (no 31 of a short month). */
export function isReportDay(value: unknown): value is ReportDay {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, DATE_LENGTH) === value;
}

/** The day `instant` falls on in Peru. */
export function reportDayOf(instant: Date): ReportDay {
  return wallClockOf(instant).slice(0, DATE_LENGTH);
}

/** The first instant of `day` in Peru (05:00 UTC). */
export function dayStartOf(day: ReportDay): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - OFFSET_MS);
}

/** The first instant of the day after `day`: the day is `[dayStartOf, dayEndOf)`. */
export function dayEndOf(day: ReportDay): Date {
  return new Date(dayStartOf(day).getTime() + MS_PER_DAY);
}

/** The day `count` days after `day` (before it when negative). */
export function addDays(day: ReportDay, count: number): ReportDay {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * MS_PER_DAY)
    .toISOString()
    .slice(0, DATE_LENGTH);
}

/** How many days go from `from` to `to`, both included; 0 or less when `to` comes first. */
export function dayCount(from: ReportDay, to: ReportDay): number {
  return (
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1
  );
}

/**
 * Days from `from` to `to`, both included, oldest first; empty when `to` comes first. Never more
 * than `MAX_REPORT_RANGE_DAYS`: a range is checked (`reportRangeIssue`) before it is walked.
 */
export function daysOf(from: ReportDay, to: ReportDay): ReportDay[] {
  const count = Math.min(Math.max(dayCount(from, to), 0), MAX_REPORT_RANGE_DAYS);
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

/** Whether `day` is over in Peru at `now`: the rules let a summary of it be stored only then. */
export function hasDayEnded(day: ReportDay, now: Date): boolean {
  return now.getTime() > dayEndOf(day).getTime();
}

/** Date and time of `instant` in Peru for a spreadsheet: `2026-12-16 15:30` (24 h, sortable). */
export function spreadsheetDateTime(instant: Date): string {
  const clock = wallClockOf(instant);
  return `${clock.slice(0, DATE_LENGTH)} ${clock.slice(TIME_START, TIME_END)}`;
}
