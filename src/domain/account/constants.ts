// "Download my data" (PLAN 10.2b-a, §11 2026-12-29). Each decision still open for the user is one
// constant here: change it and the file, its notes and the reads follow.

/**
 * Most recent orders of the account that go in the file (provisional decision, pending
 * confirmation). One more is read to know whether there were more: the file says so.
 */
export const EXPORT_ORDER_LIMIT = 2_000;

/**
 * Whether the blocks a distributor made on the account go in the file (provisional decision,
 * pending confirmation: they do not). Turning it on is not enough: the rules never let the
 * account read them (PLAN 4.4), so it would also need a change of rules.
 */
export const EXPORT_INCLUDES_BLOCKS = false;

/** Shifts, settlements and stock adjustments: the most recent of each kind, all distributors together. */
export const EXPORT_STAFF_RECORD_LIMIT = 2_000;

/** Page of every query of the download: the rules cap lists at 50. */
export const EXPORT_PAGE_SIZE = 50;

/** Stored fields that only tie documents together for the rules, never data about the person. */
export const INTERNAL_FIELDS = [
  // The log entry, stock movement or order the same request wrote (glp-domain, PLAN 3.4, 4.3).
  'lastEntryId',
  'lastMovementId',
  'lastOrderId',
  'lastCancelledOrderId',
  // The orders a shift was given and delivered last: how the rules find the order it carries.
  'currentOrderId',
  'lastDeliveredOrderId',
  // The code of the invitation a member used: the secret of a link, even once spent.
  'inviteId',
  // The versions a platform review looked at (approval tied to what was seen).
  'reviewedProfileAt',
  'reviewedSettingsAt',
] as const;

/** Name and version of the file's shape, written in it. */
export const EXPORT_FORMAT = 'hornilla-mis-datos';
export const EXPORT_FORMAT_VERSION = 1;

/**
 * One download per day per device and account (provisional decision, pending confirmation):
 * with the cap on orders a download may cost thousands of reads of the free daily quota of the
 * whole project. Only a guard of the app: a hostile client skips it (PLAN §9).
 */
export const EXPORT_ONCE_PER_DAY_PER_DEVICE = true;

/**
 * Within one visit, a second tap saves again the file already prepared, without reading
 * (provisional decision, pending confirmation).
 */
export const EXPORT_REUSES_FILE_IN_SESSION = true;

/**
 * Notes of the logs of the orders go in the file only on the change to `cancelled`, the reason
 * the customer's own screen shows (provisional decision, pending confirmation): any other note
 * is written by the staff and is asked as the privacy policy says.
 */
export const EXPORT_LOG_NOTES_ONLY_ON_CANCEL = true;

/** Uids of other people in the control of a founded distributor: the platform admin who approved. */
export const FOREIGN_CONTROL_FIELDS = ['approvedBy'] as const;
