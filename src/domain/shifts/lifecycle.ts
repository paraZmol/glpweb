import type { FieldIssueCode } from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';
import { MAX_ODOMETER_KM } from './constants';
import { canDecideShifts } from './decision';
import type { Shift } from './shift';
import { isShiftOut } from './status';

// What happens to a shift once it is out (PLAN 5.3 and 5.5, user 2026-12-15): pause and resume
// (`approved ⇄ paused`), and come back to be settled (`approved | paused → closing`). The rules of
// `shifts` in firebase/firestore.rules hold the same conditions.

interface ShiftChangeRequest {
  /** Who acts, with its role now. */
  actorUid: string;
  role: MemberRole;
  writable: boolean;
  shift: Pick<Shift, 'status' | 'driverUid'>;
}

/**
 * Whether this member may act on the shift: its own driver (with the driver role), the owner or
 * the dispatcher of the distributor (user 2026-12-15).
 */
export function actsOnShift(request: Pick<ShiftChangeRequest, 'actorUid' | 'role' | 'shift'>) {
  const isItsDriver = request.role === 'driver' && request.actorUid === request.shift.driverUid;
  return isItsDriver || canDecideShifts(request.role);
}

export type PauseRefusal =
  /** Not its driver, the owner or the dispatcher. */
  | 'notAllowed'
  /** The distributor is read-only: no business write passes (glp-domain §6.10). */
  | 'readOnly'
  /** Pausing needs an approved shift; resuming a paused one. */
  | 'notApproved'
  | 'notPaused';

/**
 * Why the shift cannot be paused (`to: 'paused'`) or resumed (`to: 'approved'`), or null. A paused
 * shift takes no orders and cannot be given one, but its driver finishes the order in hand
 * (PLAN 5.3): moving that order does not look at the shift.
 */
export function pauseRefusal(
  request: ShiftChangeRequest & { to: 'paused' | 'approved' },
): PauseRefusal | null {
  if (!actsOnShift(request)) return 'notAllowed';
  if (!request.writable) return 'readOnly';
  if (request.to === 'paused') return request.shift.status === 'approved' ? null : 'notApproved';
  return request.shift.status === 'paused' ? null : 'notPaused';
}

export type ClosingRefusal =
  | 'notAllowed'
  | 'readOnly'
  /** Only a shift that is out (approved or paused) comes back to be settled. */
  | 'notOut'
  /** Its driver still carries an order (`WITH_DRIVER`): it delivers it or the office takes it. */
  | 'carryingOrder';

/**
 * Why the shift cannot be brought back to be settled (`closing`), or null: its driver or the
 * office, while out, and with no order still with the driver (the repository reads the order the
 * shift names last, `isCarrying`). The arrival odometer is checked by `endOdometerIssue`.
 */
export function closingRefusal(
  request: ShiftChangeRequest & { carryingOrder: boolean },
): ClosingRefusal | null {
  if (!actsOnShift(request)) return 'notAllowed';
  if (!request.writable) return 'readOnly';
  if (!isShiftOut(request.shift.status)) return 'notOut';
  return request.carryingOrder ? 'carryingOrder' : null;
}

export type OdometerIssue = Extract<FieldIssueCode, 'invalid' | 'outOfRange' | 'notAbove'>;

/**
 * What is wrong with the arrival odometer, or null: whole kilometres, up to the cap, and never
 * less than at the departure (`notAbove`).
 */
export function endOdometerIssue(endKm: number, startKm: number): OdometerIssue | null {
  if (!Number.isInteger(endKm)) return 'invalid';
  if (endKm < 0 || endKm > MAX_ODOMETER_KM) return 'outOfRange';
  return endKm >= startKm ? null : 'notAbove';
}

/**
 * What is wrong with the departure odometer of a vehicle whose last settled shift came back with
 * `lastKm` (null when none was settled): never less than that (PLAN 5.1, user 2026-12-15).
 */
export function startOdometerIssue(startKm: number, lastKm: number | null): 'belowLast' | null {
  return lastKm !== null && startKm < lastKm ? 'belowLast' : null;
}
