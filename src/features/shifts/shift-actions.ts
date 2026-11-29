import * as shiftsRepo from '../../data/shifts-repo';
import type { ShiftOpeningInput } from '../../domain/shifts/opening';
import type { Load } from '../../domain/shifts/shift';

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
