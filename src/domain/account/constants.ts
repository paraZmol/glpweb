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
