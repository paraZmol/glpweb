// Live location of the drivers (PLAN 6.1, §11 2026-12-16; tracking-pwa §2). The security rules
// of Realtime Database (firebase/database.rules.json) repeat the limits marked "rules".

/** A reading less precise than this is dropped, never published (rules: accuracy 0..50). */
export const MAX_ACCURACY_METERS = 50;

/** With an order: a new position once this much time passed AND it moved `BUSY_MIN_METERS`. */
export const BUSY_MIN_SECONDS = 5;
export const BUSY_MIN_METERS = 10;

/**
 * Without an order a position every this many seconds; with one, also a sign of life this often
 * when it does not move (a driver waiting at the door must not look "sin señal").
 */
export const HEARTBEAT_SECONDS = 30;

/** Never two writes closer than this, whatever changed (rules: ts >= previous ts + 2000 ms). */
export const MIN_PUBLISH_GAP_SECONDS = 2;

/** A position older than this is no longer shown as current (PLAN 6.5): "sin señal". */
export const STALE_AFTER_SECONDS = 60;

/** Fastest speed taken as real, in metres per second (360 km/h; rules: speed 0..100). */
export const MAX_SPEED_METERS_PER_SECOND = 100;

/** Degrees of a full turn: a heading is 0 (north) up to, not including, 360. */
export const FULL_TURN_DEGREES = 360;

/**
 * Most driver positions one map listens to at once. Above the drivers a distributor has: the
 * entries of accounts that are not its drivers are dropped by whoever reads (`visibleLocations`).
 */
export const MAX_LISTENED_LOCATIONS = 100;

/**
 * A position older than this is orphaned (an app that never closed its shift): whoever holds the
 * key may remove it, and the office's map does when it opens (rules: ts older than 43200000 ms).
 */
export const ORPHAN_AFTER_SECONDS = 12 * 60 * 60;

/**
 * A disconnected position becomes removable by whoever holds the key only after this long (rules:
 * online false and ts older than 120000 ms), so a removal armed with onDisconnect never catches a
 * driver on a short cut (§11 2026-12-16).
 */
export const OFFLINE_REMOVABLE_AFTER_SECONDS = 2 * 60;
