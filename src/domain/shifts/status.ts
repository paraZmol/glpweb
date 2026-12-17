/**
 * The statuses of a shift (glp-domain §2): `requested → approved ⇄ paused`, then
 * `approved | paused → closing → closed`, or `requested → rejected`. `closing` ("por liquidar",
 * PLAN 5.5, user 2026-12-15) is still open: the driver came back and waits for the owner to
 * settle it; it takes no orders.
 */
export const SHIFT_STATUSES = [
  'requested',
  'approved',
  'paused',
  'closing',
  'rejected',
  'closed',
] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** Still running: a driver holds at most one of these (its `driverShifts` pointer names it). */
export const OPEN_SHIFT_STATUSES = [
  'requested',
  'approved',
  'paused',
  'closing',
] as const satisfies readonly ShiftStatus[];

/** Over: the pointer of the driver (and of the helper) may then name a new shift. */
export const ENDED_SHIFT_STATUSES = [
  'rejected',
  'closed',
] as const satisfies readonly ShiftStatus[];

/** Out with the load: what may be paused, resumed or brought back to be settled (PLAN 5.3, 5.5). */
export const OUT_SHIFT_STATUSES = ['approved', 'paused'] as const satisfies readonly ShiftStatus[];

export function isShiftStatus(value: unknown): value is ShiftStatus {
  return (SHIFT_STATUSES as readonly unknown[]).includes(value);
}

export function isShiftOpen(status: ShiftStatus): boolean {
  return (OPEN_SHIFT_STATUSES as readonly ShiftStatus[]).includes(status);
}

export function isShiftOut(status: ShiftStatus): boolean {
  return (OUT_SHIFT_STATUSES as readonly ShiftStatus[]).includes(status);
}

/**
 * Only an approved shift takes orders: not while requested, paused, closing, rejected or closed.
 * A paused driver still finishes the order it carries (PLAN 5.3).
 */
export function takesOrders(status: ShiftStatus): boolean {
  return status === 'approved';
}
