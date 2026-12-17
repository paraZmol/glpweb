import type { FieldIssueCode } from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';
import { MAX_ODOMETER_KM, MAX_SHIFT_KM, PAUSE_TOGGLE_MIN_SECONDS } from './constants';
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
  | 'notPaused'
  /** The shift changed less than `PAUSE_TOGGLE_MIN_SECONDS` ago. */
  | 'tooSoon';

/**
 * Milliseconds still to wait before the shift may be paused or resumed, 0 when it may: the rules
 * want `PAUSE_TOGGLE_MIN_SECONDS` since its last change (`updatedAt`, server time; `now` comes
 * from the device, whose clock may differ a little).
 */
export function pauseWaitMs(updatedAt: Date, now: Date): number {
  return Math.max(0, updatedAt.getTime() + PAUSE_TOGGLE_MIN_SECONDS * 1000 - now.getTime());
}

/**
 * Why the shift cannot be paused (`to: 'paused'`) or resumed (`to: 'approved'`), or null. A paused
 * shift takes no orders and cannot be given one, but its driver finishes the order in hand
 * (PLAN 5.3): moving that order does not look at the shift.
 */
export function pauseRefusal(
  request: ShiftChangeRequest & {
    to: 'paused' | 'approved';
    /** With the shift's `updatedAt`, also checks the wait between changes (`tooSoon`). */
    now?: Date;
    shift: Partial<Pick<Shift, 'updatedAt'>>;
  },
): PauseRefusal | null {
  if (!actsOnShift(request)) return 'notAllowed';
  if (!request.writable) return 'readOnly';
  const { status, updatedAt } = request.shift;
  if (request.to === 'paused' && status !== 'approved') return 'notApproved';
  if (request.to === 'approved' && status !== 'paused') return 'notPaused';
  const waiting = request.now && updatedAt && pauseWaitMs(updatedAt, request.now) > 0;
  return waiting ? 'tooSoon' : null;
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
 * What is wrong with the arrival odometer, or null: whole kilometres, up to the cap, never less
 * than at the departure (`notAbove`) and at most `MAX_SHIFT_KM` more (`outOfRange`). The same
 * check holds for the owner's correction at the settlement.
 */
export function endOdometerIssue(endKm: number, startKm: number): OdometerIssue | null {
  if (!Number.isInteger(endKm)) return 'invalid';
  if (endKm < 0 || endKm > MAX_ODOMETER_KM) return 'outOfRange';
  if (endKm < startKm) return 'notAbove';
  return endKm - startKm > MAX_SHIFT_KM ? 'outOfRange' : null;
}

/**
 * What is wrong with the departure odometer of a vehicle whose last settled shift came back with
 * `lastKm` (null when none was settled): never less than that (PLAN 5.1, user 2026-12-15).
 */
export function startOdometerIssue(startKm: number, lastKm: number | null): 'belowLast' | null {
  return lastKm !== null && startKm < lastKm ? 'belowLast' : null;
}

/**
 * What is wrong with the departure odometer as the owner corrects it at the settlement
 * (rules-breaker, 2026-12-16: a false departure would otherwise hold the arrival above it, and
 * reach the vehicle's odometer for good), or null. Kept as declared, it is not checked again:
 * another shift of the same vehicle may have been settled meanwhile. Changed, it is whole, within
 * `MAX_ODOMETER_KM` and not below the vehicle's last settled arrival (`lastKm`, as at the
 * opening); the corrected arrival is then judged against it (`endOdometerIssue`).
 */
export function settledStartOdometerIssue(odometers: {
  startKm: number;
  declaredStartKm: number;
  lastKm: number | null;
}): OdometerIssue | null {
  const { startKm, declaredStartKm, lastKm } = odometers;
  if (startKm === declaredStartKm) return null;
  if (!Number.isInteger(startKm)) return 'invalid';
  if (startKm < 0 || startKm > MAX_ODOMETER_KM) return 'outOfRange';
  return startOdometerIssue(startKm, lastKm) ? 'notAbove' : null;
}
