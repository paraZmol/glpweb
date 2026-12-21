import {
  collectionGroup,
  deleteField,
  doc,
  type DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  type Transaction,
  where,
  writeBatch,
} from 'firebase/firestore';
import { PENDING_LISTINGS_LIMIT, PLATFORM_LIST_PAGE_SIZE } from '../domain/tenancy/constants';
import { StaleReviewError } from '../domain/tenancy/errors';
import { isOpenToPublic, noteTextFor, type PlatformListFilter } from '../domain/tenancy/listing';
import { isSameReviewVersion, type ReviewVersion } from '../domain/tenancy/review-version';
import { trialEndingLimit } from '../domain/tenancy/status';
import type {
  DistributorControl,
  DistributorPrivateSettings,
  DistributorStatus,
  PublicDistributor,
  ReviewNoteDocument,
} from '../domain/tenancy/types';
import {
  controlConverter,
  privateSettingsConverter,
  publicDistributorConverter,
  reviewNoteConverter,
} from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { type Unsubscribe, watchDocuments } from './live';
import { collectionGroups, paths } from './paths';

const controlRef = (d: string) => doc(db, paths.distributorControl(d));
const distributorRef = (d: string) => doc(db, paths.distributor(d));
const noteRef = (d: string) => doc(db, paths.distributorReview(d));

/**
 * The documents of a review, typed, in the order `reviewOf` takes them: the public profile, the
 * control document, the private settings and the text of the note (PLAN 3.2: apart from the
 * control document, which the whole staff reads).
 */
const reviewRefs = (d: string) =>
  [
    distributorRef(d).withConverter(publicDistributorConverter),
    controlRef(d).withConverter(controlConverter),
    doc(db, paths.distributorPrivateSettings(d)).withConverter(privateSettingsConverter),
    noteRef(d).withConverter(reviewNoteConverter),
  ] as const;

/**
 * Whether the account is a platform admin. Only decides what the app shows: every admin action
 * is checked again by the rules. One billed read.
 */
export function isPlatformAdmin(uid: string): Promise<boolean> {
  return guarded(async () => (await getDoc(doc(db, paths.platformAdmin(uid)))).exists());
}

/**
 * One row of a platform list: the control document of a distributor, which carries copies of
 * its public name and link (`control.distributorName`, `control.slug`; null in a document older
 * than them — show the id instead).
 */
export interface ListedDistributor {
  distributorId: string;
  control: DistributorControl;
}

/** A listing that waits for the review of a platform admin. */
export type PendingListing = ListedDistributor;

type ControlSnapshot = QueryDocumentSnapshot<DistributorControl>;

const controls = () =>
  collectionGroup(db, collectionGroups.private).withConverter(controlConverter);

function listedOf(snapshots: readonly ControlSnapshot[]): ListedDistributor[] {
  return snapshots.flatMap((control) => {
    const distributorId = control.ref.parent.parent?.id;
    return distributorId ? [{ distributorId, control: control.data() }] : [];
  });
}

/**
 * Platform admin only: the listings that are not approved, oldest first (PLAN 2.11). A
 * collection-group query over the control documents, filtered and bounded as the rules demand:
 * it never reads the control document of an approved distributor.
 * Cost: one read per listing found (minimum one), plus one by the rules for the whole query.
 */
export function listPendingListings(options: { limit?: number } = {}): Promise<PendingListing[]> {
  const max = Math.min(options.limit ?? PENDING_LISTINGS_LIMIT, PENDING_LISTINGS_LIMIT);
  return guarded(async () => {
    const waiting = where('listingApproved', '==', false);
    const snapshot = await getDocs(query(controls(), waiting, orderBy('createdAt'), limit(max)));
    return listedOf(snapshot.docs);
  });
}

/**
 * What each list asks for, in its order; the rules accept these filters and no other. Each one
 * needs its composite index in firebase/firestore.indexes.json.
 */
const LIST_QUERIES: Record<PlatformListFilter, (now: Date) => QueryConstraint[]> = {
  inReview: () => [where('listingApproved', '==', false), orderBy('createdAt')],
  approved: () => [where('listingApproved', '==', true), orderBy('createdAt')],
  suspended: () => [where('status', '==', 'suspended'), orderBy('createdAt')],
  trialEnding: (now) => [
    where('status', '==', 'trial'),
    where('trialEndsAt', '<=', trialEndingLimit(now)),
    orderBy('trialEndsAt'),
  ],
};

/** Where a page ended. Opaque: hand it back to `listDistributors` to read the next one. */
export interface PageCursor {
  readonly last: unknown;
}

export interface DistributorPage {
  items: ListedDistributor[];
  /** Null on the last page. */
  next: PageCursor | null;
}

export interface DistributorListRequest {
  filter: PlatformListFilter;
  /** `next` of the page before; leave out for the first page. */
  after?: PageCursor | null;
  /** At most `PLATFORM_LIST_PAGE_SIZE`. */
  pageSize?: number;
  /** Device time, the current one by default. Only read by `trialEnding`. */
  now?: Date;
}

/**
 * Platform admin only: one page of the distributors in a given standing, oldest first (the
 * trials that end soon, by their end: the ones already over come first) — the
 * way to reach one that is already approved or suspended (PLAN 2.11). The name and the link come
 * in the control document, so nothing else is read.
 * Cost: one read per row plus one (the query asks for one row more to know whether a next page
 * exists; minimum one), plus one by the rules. No listener.
 */
export function listDistributors(request: DistributorListRequest): Promise<DistributorPage> {
  const size = Math.min(request.pageSize ?? PLATFORM_LIST_PAGE_SIZE, PLATFORM_LIST_PAGE_SIZE);
  const from = request.after ? [startAfter(request.after.last)] : [];
  return guarded(async () => {
    const page = query(
      controls(),
      ...LIST_QUERIES[request.filter](request.now ?? new Date()),
      ...from,
      limit(size + 1),
    );
    const found = (await getDocs(page)).docs;
    const shown = found.slice(0, size);
    const last = shown.at(-1);
    return { items: listedOf(shown), next: found.length > size && last ? { last } : null };
  });
}

/** Everything a platform admin looks at to decide on a listing. */
export interface ListingReview {
  distributorId: string;
  /** What visitors will see once it is approved. */
  profile: PublicDistributor;
  /** With the text of the note the platform sent (`reviewNote`), when there is one. */
  control: DistributorControl;
  /** The founder's contact data and what it declared about the business (RUC, record number). */
  settings: DistributorPrivateSettings;
  /** The version of `profile` and `settings` shown here: hand it to `approveListing`. */
  version: ReviewVersion;
}

/**
 * The exact `updatedAt` of a stored document as a text (seconds.nanoseconds): two versions a
 * microsecond apart must not look the same, and a `Date` only keeps milliseconds.
 */
function versionTextOf(snapshot: DocumentSnapshot<unknown>): string {
  const at: unknown = snapshot.get('updatedAt');
  if (!(at instanceof Timestamp)) return '';
  return `${at.seconds}.${String(at.nanoseconds).padStart(9, '0')}`;
}

type ReviewSnapshots = readonly [
  DocumentSnapshot<PublicDistributor>,
  DocumentSnapshot<DistributorControl>,
  DocumentSnapshot<DistributorPrivateSettings>,
  DocumentSnapshot<ReviewNoteDocument>,
];

/** The text of the current note, or the one a control document older than PLAN 3.2 kept. */
function withNoteText(control: DistributorControl, note: ReviewNoteDocument | undefined) {
  return { ...control, reviewNote: noteTextFor(control, note ?? null) ?? control.reviewNote };
}

/** Null when the profile, the control document or the settings are missing. */
function reviewOf(d: string, snapshots: ReviewSnapshots): ListingReview | null {
  const [profile, control, settings, note] = snapshots;
  const [profileData, controlData, settingsData] = [
    profile.data(),
    control.data(),
    settings.data(),
  ];
  if (!profileData || !controlData || !settingsData) return null;
  return {
    distributorId: d,
    profile: profileData,
    control: withNoteText(controlData, note.data()),
    settings: settingsData,
    version: { profile: versionTextOf(profile), settings: versionTextOf(settings) },
  };
}

/**
 * Platform admin only: the public profile, the control document, the private settings and the
 * text of the note of one distributor, read once. Null when any of the first three is missing.
 * Cost: 4 reads (one too for a note that does not exist), plus up to 6 by the rules (2 for a
 * profile that is not public, 1 each for the control document and the settings, 2 for the note).
 */
export function getListingReview(d: string): Promise<ListingReview | null> {
  return guarded(async () => {
    const [profile, control, settings, note] = reviewRefs(d);
    const reads = [getDoc(profile), getDoc(control), getDoc(settings), getDoc(note)] as const;
    return reviewOf(d, await Promise.all(reads));
  });
}

/**
 * Platform admin only: the same four documents, live, for as long as the review of that one
 * distributor is on screen (PLAN 2.11): an edit of its owner shows at once instead of staying
 * hidden behind what was loaded. `onChange` receives null when the profile, the control document
 * or the settings are missing. Only what the server confirmed is reported, never a cached copy:
 * the admin decides on it, and `version` must be the stored one. Without a connection nothing is
 * reported.
 * Four listeners on single documents. Cost: what `getListingReview` costs when it starts, then
 * one read per document that changes. Call the returned function when the screen closes.
 */
export function watchListingReview(
  d: string,
  onChange: (review: ListingReview | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const report = (snapshots: ReviewSnapshots) => onChange(reviewOf(d, snapshots));
  return watchDocuments(reviewRefs(d), report, onError, { serverOnly: true });
}

/**
 * A control document older than the copies of the public name and link gains them the next time
 * a platform admin decides on it: one more read, only for those documents.
 */
async function missingCopies(tx: Transaction, d: string, control: DistributorControl) {
  if (control.distributorName !== null && control.slug !== null) return {};
  const profile = (
    await tx.get(distributorRef(d).withConverter(publicDistributorConverter))
  ).data();
  return profile ? { distributorName: profile.name, slug: profile.slug } : {};
}

export interface ApprovalRequest {
  d: string;
  adminUid: string;
  /** `version` of the `ListingReview` the admin looked at. */
  seen: ReviewVersion;
  /** Device time, to derive the public flag. */
  now: Date;
}

/**
 * Platform admin only: approves a listing (PLAN 2.11) AS THE ADMIN SAW IT. The transaction reads
 * the public profile and the private settings again: if either is no longer at the version in
 * `seen`, nothing is written and it throws `StaleReviewError` — show the new data and ask again.
 * The rules hold the same lock: the approval stores the two versions it is for
 * (`reviewedProfileAt`, `reviewedSettingsAt`) and is refused unless they are the stored ones.
 * The approval is signed with the admin's own account and server time, the note for the owner
 * and the mark of its correction are removed, and the public flag follows in the same
 * transaction: the distributor becomes visible if it may operate.
 * `now` is the device time: within seconds of the end of a trial the rules may disagree with it
 * and refuse; trying again settles it. Returns false when the distributor does not exist.
 * Cost: 3 reads + 3 writes (the text of the note is deleted, also when there is none), plus 9
 * lookups by the rules (4 for the control document, 3 for the public one, 2 for the note).
 */
export function approveListing({ d, adminUid, seen, now }: ApprovalRequest): Promise<boolean> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const [profileRef, typedControlRef, settingsRef] = reviewRefs(d);
      const control = (await tx.get(typedControlRef)).data();
      const profile = await tx.get(profileRef);
      const settings = await tx.get(settingsRef);
      const profileData = profile.data();
      if (!control || !profileData || !settings.exists()) return false;
      const stored = { profile: versionTextOf(profile), settings: versionTextOf(settings) };
      if (!isSameReviewVersion(seen, stored)) throw new StaleReviewError();
      const acceptingOrders = isOpenToPublic({ ...control, listingApproved: true }, now);
      tx.update(controlRef(d), {
        // A control document older than the copies of the public name and link gains them now.
        distributorName: profileData.name,
        slug: profileData.slug,
        listingApproved: true,
        approvedAt: serverTimestamp(),
        approvedBy: adminUid,
        reviewedProfileAt: profile.get('updatedAt') ?? null,
        reviewedSettingsAt: settings.get('updatedAt') ?? null,
        ...withoutNote(),
        updatedAt: serverTimestamp(),
      });
      tx.delete(noteRef(d));
      tx.update(distributorRef(d), { acceptingOrders, updatedAt: serverTimestamp() });
      return true;
    }),
  );
}

/**
 * What leaves the control document with a note: its mark, the mark of a correction (a new
 * decision is a new question) and the text a control document older than PLAN 3.2 kept there.
 */
const withoutNote = () => ({
  reviewNoteAt: deleteField(),
  reviewNote: deleteField(),
  correctedAt: deleteField(),
});

/**
 * Platform admin only: sends a listing back to its owner (a refusal, or an approval that is
 * withdrawn), with an optional note. The distributor leaves the search and its public profile
 * closes to visitors in the same batch. `note` must be trimmed and within
 * `REVIEW_NOTE_MAX_LENGTH`; an empty one removes the note. Whatever correction the owner had
 * marked is cleared with it: this is a new question (the rules demand it).
 * The note goes in two pieces stamped with the same server time (PLAN 3.2): the mark
 * `reviewNoteAt` in the control document, which the whole staff reads (its panel says something
 * must be corrected), and the text in `private/review`, which only the founder reads: a note may
 * speak of the RUC or the record number.
 * Cost: 3 writes, plus 8 lookups by the rules (7 without a note). Fails with
 * `PermissionDeniedError` when the distributor does not exist.
 */
export function returnListingToReview(d: string, note: string): Promise<void> {
  return guarded(() => {
    const batch = writeBatch(db);
    batch.update(controlRef(d), {
      listingApproved: false,
      approvedAt: deleteField(),
      approvedBy: deleteField(),
      reviewedProfileAt: deleteField(),
      reviewedSettingsAt: deleteField(),
      ...withoutNote(),
      ...(note === '' ? {} : { reviewNoteAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    });
    if (note === '') batch.delete(noteRef(d));
    else batch.set(noteRef(d), { note, writtenAt: serverTimestamp() });
    batch.update(distributorRef(d), { acceptingOrders: false, updatedAt: serverTimestamp() });
    return batch.commit();
  });
}

/**
 * Platform admin only: changes where a distributor stands (suspend, reactivate, activate, mark past
 * due) and, in the same transaction, the public "takes orders" flag that follows from it. The rules
 * refuse a status change that would leave the two documents disagreeing. A distributor that is
 * suspended stops being readable by visitors at once: its name and phones leave with the flag.
 * The approval of its listing, its note and the mark of a correction are not touched. `next`
 * is the new status, or a function that
 * chooses it from the control document read inside the transaction, again if another admin
 * writes it meanwhile; what that function throws reaches the caller and nothing is written.
 * `now` is the device time: within seconds of the end of a trial the rules may disagree with it
 * and refuse; trying again settles it. Returns false when the distributor does not exist.
 * Cost: 1 read + 2 writes, plus 5 lookups by the rules over 4 documents.
 */
export function setDistributorStatus(
  d: string,
  next: DistributorStatus | ((control: DistributorControl) => DistributorStatus),
  now: Date,
): Promise<boolean> {
  return guarded(() =>
    runTransaction(db, async (tx) => {
      const control = (await tx.get(controlRef(d).withConverter(controlConverter))).data();
      if (!control) return false;
      const status = typeof next === 'function' ? next(control) : next;
      const acceptingOrders = isOpenToPublic({ ...control, status }, now);
      const copies = await missingCopies(tx, d, control);
      tx.update(controlRef(d), { ...copies, status, updatedAt: serverTimestamp() });
      tx.update(distributorRef(d), { acceptingOrders, updatedAt: serverTimestamp() });
      return true;
    }),
  );
}
