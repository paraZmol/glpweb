import * as lifecycleRepo from '../../data/shift-lifecycle-repo';
import * as settlementRepo from '../../data/shift-settlement-repo';
import * as shiftsRepo from '../../data/shifts-repo';
import type { SettlementCount } from '../../domain/shifts/settlement';
import type { ShiftOpeningInput } from '../../domain/shifts/opening';
import type { Load } from '../../domain/shifts/shift';
import type { OdometerChanges } from './settlement-odometer';

// Use cases of the shift (PLAN 5.1–5.2, minimum brought forward on 2026-11-22) for the screens of
// the driver and the office. Each one goes through the repository, whose transaction runs the
// domain's checks against the documents as they are now; the security rules check the same
// again. Errors: `InvalidInputError` (the form), `ShiftNotOpenedError`, `ShiftDecisionError`,
// `ShiftNotFoundError` (see shift-messages.ts), `PermissionDeniedError`, `OfflineError`.
// Transactions do not work offline: these actions are refused, never queued.

export type { ShiftActor } from '../../data/shifts-repo';

/**
 * The driver opens its shift declaring vehicle, load, odometer and (truck) helper. Returns the
 * id. The office then counts and approves or rejects it.
 */
export function openShift(
  distributorId: string,
  driverUid: string,
  input: ShiftOpeningInput,
): Promise<string> {
  return shiftsRepo.openShift({ distributorId, driverUid, input });
}

/**
 * The owner or the dispatcher lets the shift out with what it counted (`approvedLoad` may differ
 * from the declared load); the plant stock goes down by that load in the same transaction.
 */
export function approveShift(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
  approvedLoad: Load,
): Promise<void> {
  return shiftsRepo.approveShift({ distributorId, shiftId, actor, approvedLoad });
}

/** The owner or the dispatcher does not let the shift out, saying why. */
export function rejectShift(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
  note: string,
): Promise<void> {
  return shiftsRepo.rejectShift({ distributorId, shiftId, actor, note });
}

// Phase 5 (PLAN 5.3, 5.5; user 2026-12-15). Errors besides the above: `ShiftChangeError`,
// `ShiftSettlementError` (see shift-messages.ts).

/**
 * Its driver, the owner or the dispatcher pause an approved shift: no new orders until it is
 * resumed; the order in hand is still delivered.
 */
export function pauseShift(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
): Promise<void> {
  return lifecycleRepo.pauseShift({ distributorId, shiftId, actor, to: 'paused' });
}

/** Its driver, the owner or the dispatcher resume a paused shift. */
export function resumeShift(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
): Promise<void> {
  return lifecycleRepo.pauseShift({ distributorId, shiftId, actor, to: 'approved' });
}

/**
 * Its driver or the office end the delivery round with the arrival odometer: the shift waits
 * for the owner's settlement ("por liquidar"). Refused while the driver still carries an order.
 */
export function bringShiftBack(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
  endOdometerKm: number,
): Promise<void> {
  return lifecycleRepo.bringShiftBack({ distributorId, shiftId, actor, endOdometerKm });
}

/**
 * The owner settles a shift that came back with what it counted: full cylinders back and empties
 * by product, the cash received and, with any difference, a note; and, only if one was wrong, the
 * departure or arrival odometer corrected. Closes the shift, puts the cylinders back in the plant
 * stock and records the odometer of the vehicle, in one transaction.
 */
export function settleShift(
  distributorId: string,
  shiftId: string,
  actor: shiftsRepo.ShiftActor,
  settled: { count: SettlementCount } & OdometerChanges,
): Promise<void> {
  return settlementRepo.settleShift({ distributorId, shiftId, actor, ...settled });
}
