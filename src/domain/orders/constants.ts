// Limits of an order (PLAN 4.2–4.6, §11 of 2026-10-16), shared by the forms, the repositories and
// firebase/firestore.rules. The rules cannot import this file: when a value changes here, change
// it there too. The rules tests in firebase/tests read these constants, so a mismatch fails.

export { DEFAULT_MAX_CYLINDERS_PER_ORDER, MAX_PRICE_CENTS } from '../tenancy/constants';

/**
 * Lines of one order. A free unit of "lleva 2 paga 1" takes a line of its own. The rules price
 * every line against the catalogue, one read and about 85 expressions each, in a single document
 * evaluation (10 reads, 1 000 expressions): six fit with room to spare (measured 2026-11-22;
 * PLAN §11). Six lines also mean at most six products to read.
 */
export const MAX_ORDER_LINES = 6;

/**
 * Different promotions one order may take (PLAN 4.2, 2026-12-13). Each one is a document more
 * that the request writes and the rules read, and a request reads at most 20 different documents:
 * the heaviest app order (six products, replacing a finished live order) already reads 16. When
 * more would apply, the pricer keeps the ones that save the customer the most. Accepted by the
 * user on 2026-12-13 (PLAN §11).
 */
export const MAX_PROMOTIONS_PER_ORDER = 3;

/**
 * Cylinders of a phone order. The office may go over the distributor's `maxCylindersPerOrder`
 * (a business served by the truck); this is only the sanity cap against typos.
 */
export const MAX_PHONE_ORDER_CYLINDERS = 99;

/** Free text of a cancellation with the reason `other`, and of taking a driver off an order. */
export const ORDER_NOTE_MAX_LENGTH = 200;

/**
 * How much more than the total a customer may hand over in cash: the largest Peruvian bill,
 * S/ 200. Beyond that it is a typo in the amount, not a payment.
 */
export const MAX_CASH_OVERPAY_CENTS = 20_000;

/**
 * Seconds that must pass between "Ya llegué" (`arrived`) and "Entregado" (PLAN 5.4, user
 * 2026-12-15): the rules compare `request.time` with `arrivedAt`, so a delivery cannot be faked in
 * a few seconds. `deliveryWaitSecondsLeft` gives the screen its countdown.
 */
export const MIN_SECONDS_BEFORE_DELIVERED = 30;

export const RATING_MIN = 1;
export const RATING_MAX = 5;

/** Promised time (glp-domain §1): plant → address at urban speed, plus dispatch. */
export const URBAN_SPEED_KMH = 20;
export const DISPATCH_MINUTES = 5;
export const MIN_PROMISE_DISTANCE_KM = 0.5;

/** A page of orders: the office's live board, a customer's or a driver's list. The rules cap 50. */
export const ORDERS_QUERY_LIMIT = 50;

/** Entries of the log of one order read at once; the rules cap 50. */
export const ORDER_HISTORY_LIMIT = 50;
