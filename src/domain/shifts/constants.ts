// Limits of a shift (PLAN 5.1–5.2, minimum brought forward on 2026-11-22), shared by the forms,
// the repositories and firebase/firestore.rules. The rules cannot import this file: when a value
// changes here, change it there too. The rules tests in firebase/tests read these constants, so a
// mismatch fails.

/**
 * Products in one load. Approving a shift moves the plant stock of each product in the same
 * request, and the rule of the shift reads each movement: 2 reads (member, control) + one per
 * product must stay within 10 per document, and the whole request (shift, movements, stock)
 * within 20 distinct documents (PLAN §11, 2026-11-22). Six, like the lines of an order.
 */
export const MAX_LOAD_PRODUCTS = 6;

/** Full cylinders of one product in a load: the vehicles' own cap ("no practical limit"). */
export const MAX_LOAD_UNITS = 999;

/** Odometer at departure, whole kilometres. */
export const MAX_ODOMETER_KM = 9_999_999;

/**
 * Kilometres one shift may add to the odometer (security review, 2026-12-15): a typo or a false
 * arrival would otherwise raise the vehicle's odometer for good, and no later shift could leave
 * with less. Generous for a day of city deliveries; checked when the shift comes back and when
 * the owner settles it (and may correct it).
 */
export const MAX_SHIFT_KM = 1_000;

/**
 * Seconds between two changes of a shift before it may be paused or resumed (security review,
 * 2026-12-15): a cap on how fast a client can flip it, measured from the shift's `updatedAt`.
 */
export const PAUSE_TOGGLE_MIN_SECONDS = 10;

/** Why the office does not let the shift out. */
export const REJECTION_NOTE_MAX_LENGTH = 200;

/** A page of shifts: the office's list, or a driver's own. The rules cap 50. */
export const SHIFTS_QUERY_LIMIT = 50;

/** The latest settled shifts the office lists ("Liquidadas", 2026-12-16). */
export const SETTLED_SHIFTS_LIMIT = 20;

/** Why the counted cylinders or cash do not match what was expected (PLAN 5.5). */
export const SETTLEMENT_NOTE_MAX_LENGTH = 200;

/** Cash counted at a settlement, in cents: a sanity cap against typos (S/ 999,999.99). */
export const MAX_SETTLEMENT_CASH_CENTS = 99_999_999;

/** Empty cylinders received at a settlement, of one product. */
export const MAX_EMPTIES_RECEIVED = 999;

/** A driver's settlements read at once; the rules cap 50. */
export const SETTLEMENTS_QUERY_LIMIT = 50;
