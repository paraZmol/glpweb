import { checkVisibleText, type Validated } from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';
import { REJECTION_NOTE_MAX_LENGTH } from './constants';
import { type LoadIssue, loadIssue, plantShortfall } from './load';
import type { Load, Shift } from './shift';

/**
 * Who approves or rejects a departure (glp-domain §2): the owner and the dispatcher, never the
 * driver (invariant 5). firebase/firestore.rules holds the same list in the rule of `shifts`.
 * Nor the driver of that shift with another role now (`decisionRefusal`: `ownShift`).
 */
export const SHIFT_DECIDER_ROLES = ['owner', 'dispatcher'] as const satisfies readonly MemberRole[];

export function canDecideShifts(role: MemberRole): boolean {
  return (SHIFT_DECIDER_ROLES as readonly MemberRole[]).includes(role);
}

export type DecisionRefusal =
  | 'notAllowed'
  | 'readOnly'
  /**
   * The caller opened that shift as a driver and changed role while it waited: nobody decides
   * its own departure (rules-breaker, 2026-12-05).
   */
  | 'ownShift'
  /** Only a shift that waits is approved or rejected, once. */
  | 'notRequested';

export type ApprovalRefusal =
  | DecisionRefusal
  | LoadIssue
  /** The plant does not hold the full cylinders of the load (`plantShortfall` says which). */
  | 'notEnoughPlantStock';

interface DecisionRequest {
  /** Who decides, with its role now. */
  deciderUid: string;
  role: MemberRole;
  writable: boolean;
  shift: Pick<Shift, 'status' | 'vehicle' | 'driverUid'>;
}

function decisionRefusal(request: DecisionRequest): DecisionRefusal | null {
  if (!canDecideShifts(request.role)) return 'notAllowed';
  if (request.shift.driverUid === request.deciderUid) return 'ownShift';
  if (!request.writable) return 'readOnly';
  return request.shift.status === 'requested' ? null : 'notRequested';
}

/**
 * Why the departure cannot be approved with `approvedLoad` (the office counted it and may change
 * the declared quantities), or null. The load must fit the copy of the vehicle and the plant
 * must hold it: approving takes those full cylinders out of `plantStock` in the same transaction.
 */
export function approvalRefusal(
  request: DecisionRequest & { approvedLoad: Load; plantFull: Readonly<Record<string, number>> },
): ApprovalRefusal | null {
  const refusal = decisionRefusal(request);
  if (refusal) return refusal;
  const badLoad = loadIssue(request.approvedLoad, request.shift.vehicle);
  if (badLoad) return badLoad;
  return plantShortfall(request.approvedLoad, request.plantFull).length > 0
    ? 'notEnoughPlantStock'
    : null;
}

/** Why the shift cannot be rejected now, or null (the note is checked by `prepareRejectionNote`). */
export function rejectionRefusal(request: DecisionRequest): DecisionRefusal | null {
  return decisionRefusal(request);
}

const SPACES = /\s+/g;

/** Rejecting needs a reason the driver can read: visible text up to 200 (glp-domain §2). */
export function prepareRejectionNote(raw: string): Validated<string> {
  const note = raw.trim().replace(SPACES, ' ');
  const code = checkVisibleText(note, 1, REJECTION_NOTE_MAX_LENGTH);
  return code ? { ok: false, issues: [{ field: 'note', code }] } : { ok: true, value: note };
}

/**
 * The id of the movement of the plant stock that takes product `productId` out for shift
 * `shiftId`. Fixed, so the rules find it without a query and a departure is never written twice.
 */
export function departureMovementIdOf(shiftId: string, productId: string): string {
  return `${shiftId}-out-${productId}`;
}
