import type { Session } from '../../domain/auth/session';
import { prepareReviewNote } from '../../domain/tenancy/listing';
import type { ReviewVersion } from '../../domain/tenancy/review-version';
import { canChangeStatus } from '../../domain/tenancy/status-changes';
import type { DistributorControl } from '../../domain/tenancy/types';
import {
  activateDistributor,
  approveDistributor,
  markDistributorPastDue,
  reactivateDistributor,
  returnDistributorToReview,
  suspendDistributor,
} from './platform-actions';

/** What a platform admin can decide on one distributor (PLAN 2.11, 9.2a). */
export const REVIEW_ACTIONS = [
  'approve',
  'requestChanges',
  'activate',
  'markPastDue',
  'suspend',
  'reactivate',
] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

type Standing = Pick<DistributorControl, 'status' | 'listingApproved'>;

const APPLIES: Record<ReviewAction, (control: Standing) => boolean> = {
  approve: (control) => !control.listingApproved,
  // Also on an approved listing: it withdraws the approval and tells the owner why.
  requestChanges: () => true,
  suspend: (control) => control.status !== 'suspended',
  activate: (control) => canChangeStatus('activate', control.status),
  markPastDue: (control) => canChangeStatus('markPastDue', control.status),
  // Only a suspension: what ends a pending payment is `activate`.
  reactivate: (control) => canChangeStatus('reactivate', control.status),
};

/** The decisions that make sense for where the distributor stands, in the order they are shown. */
export function reviewActionsOf(control: Standing): ReviewAction[] {
  return REVIEW_ACTIONS.filter((action) => APPLIES[action](control));
}

const NOTE_REQUIRED =
  'Escribe qué debe corregir: es lo que la distribuidora va a leer en su panel.';
const NOTE_TOO_LONG = 'La nota es demasiado larga. Resúmela.';

/**
 * "Pedir cambios" always carries a note: sending a listing back without saying why would leave
 * its owner guessing. Returns the message for the field, or null when the note can be sent.
 * (The repository accepts an empty note; the screen does not.)
 */
export function reviewNoteProblemOf(note: string): string | null {
  if (note.trim() === '') return NOTE_REQUIRED;
  return prepareReviewNote(note).ok ? null : NOTE_TOO_LONG;
}

/** The distributor was deleted between the list and the decision. */
export class ListingGoneError extends Error {
  constructor() {
    super('The distributor no longer exists');
    this.name = 'ListingGoneError';
  }
}

export interface ReviewRequest {
  action: ReviewAction;
  admin: Session;
  distributorId: string;
  /** Only read by `requestChanges`. */
  note: string;
  /** Only read by `approve`: the version of the listing the admin looked at. */
  seen: ReviewVersion;
}

/**
 * Carries out one decision. Nothing here is optimistic: it resolves once the server has it.
 * Throws `ListingGoneError`, `InvalidInputError`, `PermissionDeniedError`, `OfflineError`,
 * `StaleReviewError` for an approval of a listing that changed since `seen`, or
 * `StatusChangeRefusedError` when the plan was moved meanwhile and the decision no longer applies.
 */
export async function runReviewAction(request: ReviewRequest): Promise<void> {
  const { action, admin, distributorId, note, seen } = request;
  if (action === 'requestChanges') return returnDistributorToReview(distributorId, note);
  const found = await {
    approve: () => approveDistributor(admin, distributorId, seen),
    suspend: () => suspendDistributor(distributorId),
    activate: () => activateDistributor(distributorId),
    markPastDue: () => markDistributorPastDue(distributorId),
    reactivate: () => reactivateDistributor(distributorId),
  }[action]();
  if (!found) throw new ListingGoneError();
  return undefined;
}
