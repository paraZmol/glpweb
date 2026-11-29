/**
 * The statuses of a shift (glp-domain §2): `requested → approved ⇄ paused → closed`, or
 * `requested → rejected`. Only `requested`, `approved` and `rejected` are reached today (PLAN
 * 5.1–5.2, minimum brought forward on 2026-11-22); pausing (5.3) and closing with the settlement
 * (5.5) come with phase 5.
 */
export const SHIFT_STATUSES = ['requested', 'approved', 'paused', 'rejected', 'closed'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** Still running: a driver holds at most one of these (its `driverShifts` pointer names it). */
export const OPEN_SHIFT_STATUSES = [
  'requested',
  'approved',
  'paused',
] as const satisfies readonly ShiftStatus[];

/** Over: the pointer of the driver may then name a new shift. */
export const ENDED_SHIFT_STATUSES = [
  'rejected',
  'closed',
] as const satisfies readonly ShiftStatus[];

export function isShiftStatus(value: unknown): value is ShiftStatus {
  return (SHIFT_STATUSES as readonly unknown[]).includes(value);
}

export function isShiftOpen(status: ShiftStatus): boolean {
  return (OPEN_SHIFT_STATUSES as readonly ShiftStatus[]).includes(status);
}

/** Only an approved shift takes orders: not while requested, paused, rejected or closed. */
export function takesOrders(status: ShiftStatus): boolean {
  return status === 'approved';
}
