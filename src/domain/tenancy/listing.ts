import { REVIEW_NOTE_MAX_LENGTH } from './constants';
import { checkText, type Validated } from './field-checks';
import { isWritable, trialEndingLimit } from './status';
import type { DistributorControl, DistributorStatus, ReviewNoteDocument } from './types';

type ListingInput = Pick<DistributorControl, 'status' | 'trialEndsAt' | 'listingApproved'>;

/**
 * The value the public `acceptingOrders` flag must carry (PLAN 2.11): the distributor may
 * operate AND a platform admin approved its listing. It is also what makes the public profile
 * readable by visitors. firebase/firestore.rules repeats it (`isOpenData`).
 */
export function isOpenToPublic(control: ListingInput, now: Date): boolean {
  return control.listingApproved && isWritable(control, now);
}

/**
 * Where a distributor stands with the review of its listing, for its own panel:
 * - `inReview`: waiting for a platform admin (a new one, or one that changed what identifies it);
 * - `changesRequested`: sent back with a note the owner should read;
 * - `correctionsSent`: the owner answered that note with a correction and waits again; the note
 *   stays until a platform admin decides;
 * - `listed`: approved and operating, so visitors see it;
 * - `notOperating`: approved, but suspended, past due or with the trial over.
 */
export type ListingState =
  'inReview' | 'changesRequested' | 'correctionsSent' | 'listed' | 'notOperating';

type NoteTrail = Pick<DistributorControl, 'reviewNoteAt' | 'reviewNote'>;
type ReviewTrail = Pick<DistributorControl, 'listingApproved' | 'correctedAt'> & NoteTrail;

/**
 * Whether a platform admin left a note: the mark every reader of the control document sees, or
 * the text a control document older than PLAN 3.2 kept in place.
 */
export function hasReviewNote(control: NoteTrail): boolean {
  return control.reviewNoteAt !== null || Boolean(control.reviewNote);
}

export function listingStateOf(control: ListingInput & ReviewTrail, now: Date): ListingState {
  if (control.listingApproved) return isWritable(control, now) ? 'listed' : 'notOperating';
  if (!hasReviewNote(control)) return 'inReview';
  return control.correctedAt ? 'correctionsSent' : 'changesRequested';
}

/**
 * Whether an edit by the owner answers a note of the platform: the listing waits with a note.
 * The edit then carries the correction mark (`correctedAt`) in the same request. The rules hold
 * the same condition (the mark is refused anywhere else).
 */
export function answersReviewNote(control: Omit<ReviewTrail, 'correctedAt'>): boolean {
  return !control.listingApproved && hasReviewNote(control);
}

/**
 * The text of the note that goes with the control document: the one written together with its
 * mark (same server time), so a text left behind by an older decision is never shown as the
 * current one. Null when there is no such text.
 */
export function noteTextFor(
  control: Pick<DistributorControl, 'reviewNoteAt'>,
  stored: ReviewNoteDocument | null,
): string | null {
  if (stored === null || control.reviewNoteAt === null) return null;
  return stored.writtenAt.getTime() === control.reviewNoteAt.getTime() ? stored.note : null;
}

/**
 * The filters of the platform's list of distributors. `approved` includes the approved ones
 * that are suspended; `suspended` includes the suspended ones that were never approved;
 * `trialEnding` holds the trials that end within `TRIAL_ENDING_DAYS` days or are already over,
 * approved or not (PLAN 9.1a).
 */
export const PLATFORM_LIST_FILTERS = ['inReview', 'approved', 'trialEnding', 'suspended'] as const;
export type PlatformListFilter = (typeof PLATFORM_LIST_FILTERS)[number];

/** Whether a distributor shows in one list of the platform. The repository asks the same. */
export function isInPlatformList(
  control: ListingInput,
  filter: PlatformListFilter,
  now: Date,
): boolean {
  if (filter === 'suspended') return control.status === 'suspended';
  if (filter === 'trialEnding') {
    return control.status === 'trial' && control.trialEndsAt <= trialEndingLimit(now);
  }
  return control.listingApproved === (filter === 'approved');
}

/**
 * The list a distributor is looked for in when nothing says which: a suspended one among the
 * suspended (it is where it can be reactivated), else by whether its listing is approved.
 * Never `trialEnding`: every trial in it is in one of those too.
 */
export function platformListOf(
  control: Pick<DistributorControl, 'status' | 'listingApproved'>,
): PlatformListFilter {
  if (control.status === 'suspended') return 'suspended';
  return control.listingApproved ? 'approved' : 'inReview';
}

/**
 * What a customer uses to recognise, reach, place and pay the business: its name, its phones, its
 * address, where its plant is and its Yape/Plin number. Changing any of them after the approval sends the listing back
 * to review: otherwise an approved distributor could turn into somebody else overnight, write
 * another phone in its address line or move to a city nobody reviewed it for. The delivery
 * radius and the schedule are routine adjustments and do not (PLAN §9). The rules hold the same
 * list.
 */
export const IDENTITY_FIELDS = [
  'name',
  'contactPhone',
  'whatsapp',
  'addressLine',
  'plant',
  // The number customers pay to (PLAN 5.4, legal review of 2026-12-15): a swapped number could
  // divert payments, so it is reviewed like the phones.
  'yapePlinPhone',
] as const;

export function touchesIdentity(patch: object): boolean {
  return IDENTITY_FIELDS.some((field) => field in patch);
}

/**
 * An account whose distributor is read-only (suspended, past due or with the trial over) cannot
 * found another one: a new one would be thirty fresh days of trial. A distributor that is only
 * waiting for its review does not block.
 */
export function hasReadOnlyDistributor(
  controls: readonly Pick<DistributorControl, 'status' | 'trialEndsAt'>[],
  now: Date,
): boolean {
  return controls.some((control) => !isWritable(control, now));
}

/**
 * The status a suspended distributor returns to when a platform admin reactivates it: back on
 * its trial while the trial still runs, otherwise `active` (the admin is saying it is in good
 * standing).
 */
export function statusAfterReactivation(
  control: Pick<DistributorControl, 'trialEndsAt'>,
  now: Date,
): DistributorStatus {
  return control.trialEndsAt.getTime() > now.getTime() ? 'trial' : 'active';
}

/**
 * The note a platform admin leaves for the owner when it sends a listing back. Optional: an
 * empty note is valid and means "no note". The rules hold the same bound.
 */
export function prepareReviewNote(raw: string): Validated<string> {
  const note = raw.trim();
  const code = checkText(note, 0, REVIEW_NOTE_MAX_LENGTH);
  return code ? { ok: false, issues: [{ field: 'reviewNote', code }] } : { ok: true, value: note };
}
