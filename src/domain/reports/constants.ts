// Limits of the reports (PLAN 8.1–8.2, §11 2026-12-16), shared by the use cases, the repositories
// and firebase/firestore.rules. The rules cannot import this file: when a value changes here,
// change it there too. The rules tests in firebase/tests read these constants, so a mismatch fails.

/**
 * Minutes the report day is ahead of UTC: Peru (UTC−5, no daylight saving since 1994). Fixed,
 * not the distributor's time zone, because the rules check "the day is over" with the same
 * number and cannot read a time-zone database.
 */
export const REPORT_UTC_OFFSET_MINUTES = -300;

/** Days of the longest range a report covers, today included. */
export const MAX_REPORT_RANGE_DAYS = 31;

/**
 * Orders read for one day. A day with more is shown as incomplete and never stored as a summary:
 * the cap keeps one opening of a day under 1 000 reads of the free quota.
 */
export const MAX_ORDERS_PER_REPORT_DAY = 1000;

/** Orders of one CSV export (PLAN 8.2): one read each. */
export const MAX_CSV_ORDERS = 3000;

/** Shifts of one CSV export: one read each, plus one per settlement. */
export const MAX_CSV_SHIFTS = 500;

/** Ratings read for one report: one read each. */
export const MAX_REPORT_RATINGS = 1000;

/**
 * Drivers a day summary may name, and product lines (product × sale mode) a sales summary may
 * hold: 100 members is the cap of the staff list, 30 products sold two ways.
 */
export const MAX_SUMMARY_DRIVERS = 100;
export const MAX_SUMMARY_PRODUCTS = 60;

/**
 * Shape of the stored day summaries. A summary of another version is computed again. 2: the
 * waits of each driver as a fixed-size text (security review, 2026-12-16).
 */
export const DAY_SUMMARY_VERSION = 2;

/**
 * Oldest day a summary may be stored for, counted from its start (security review, 2026-12-16):
 * the rules refuse older days, and days before the distributor was founded. Older days are still
 * reported, computed from their orders.
 */
export const MAX_SUMMARY_AGE_DAYS = 400;

/**
 * Minutes before the owner may store again a summary it stored itself (security review,
 * 2026-12-16): a loop cannot rewrite it on every request. A summary stored by another account may
 * be stored again at once: that is how the owner replaces one it does not trust.
 */
export const SUMMARY_REWRITE_MIN_MINUTES = 60;
