import { reportDayOf } from '../reports/report-day';
import type { OrderStatus } from '../orders/status';
import { MEMBER_ROLES, type MemberRole } from '../tenancy/types';
import {
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  EXPORT_LOG_NOTES_ONLY_ON_CANCEL,
  EXPORT_ORDER_LIMIT,
  EXPORT_STAFF_RECORD_LIMIT,
  FOREIGN_CONTROL_FIELDS,
  INTERNAL_FIELDS,
} from './constants';
import {
  type CappedSection,
  FULL_COPY_NOTE,
  NOT_INCLUDED,
  truncationNotice,
} from './data-export-notes';

// "Download my data" (PLAN 10.2b-a): the file the person's browser builds from what the rules
// let it read, the same list as scripts/export-account.mjs within those reads. Nothing here
// reads a clock or knows about Firestore: the documents come in as plain JSON with their path.

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonRecord;
export interface JsonRecord {
  readonly [key: string]: JsonValue;
}

/** A stored document as plain JSON (dates as ISO text), with where it lives. */
export interface StoredRecord {
  readonly path: string;
  readonly data: JsonRecord;
}

/** A list cut at a cap: `hasMore` when the cap left records out. */
export interface Capped<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
}

/** One order of the account as a customer, with what hangs from it. */
export interface ExportedOrder {
  readonly order: StoredRecord;
  readonly contact: StoredRecord | null;
  /** Oldest first. */
  readonly history: readonly StoredRecord[];
  readonly rating: StoredRecord | null;
}

/** A distributor the account founded (`users.ownedDistributorIds`, control naming it owner). */
export interface FoundedDistributor {
  readonly distributorId: string;
  readonly publicProfile: JsonRecord | null;
  readonly control: JsonRecord | null;
  readonly privateSettings: JsonRecord | null;
  readonly reviewNote: JsonRecord | null;
}

/** Everything read for the file. */
export interface AccountExportSource {
  readonly uid: string;
  readonly signInAccount: JsonRecord | null;
  readonly profile: JsonRecord | null;
  readonly addresses: readonly StoredRecord[];
  readonly legalAcceptances: readonly StoredRecord[];
  readonly memberships: readonly StoredRecord[];
  readonly isPlatformAdmin: boolean;
  readonly foundedDistributors: readonly FoundedDistributor[];
  readonly orders: Capped<ExportedOrder>;
  readonly liveOrders: readonly StoredRecord[];
  readonly shifts: Capped<StoredRecord>;
  readonly driverShiftPointers: readonly StoredRecord[];
  readonly shiftSettlements: Capped<StoredRecord>;
  readonly stockAdjustments: Capped<StoredRecord>;
}

/** What a membership lets the account read about its own work there (same as the rules). */
export interface StaffReach {
  /** Its shifts as a driver and their settlements: an active owner or driver. */
  readonly shifts: boolean;
  /** Its adjustments of the plant stock: an active owner or dispatcher. */
  readonly stockAdjustments: boolean;
}

const isMemberRole = (value: JsonValue | undefined): value is MemberRole =>
  typeof value === 'string' && (MEMBER_ROLES as readonly string[]).includes(value);

/** The reads a stored membership opens; none for an inactive or unknown one. */
export function staffReachOf(membership: JsonRecord): StaffReach {
  const role = membership.role;
  if (membership.active !== true || !isMemberRole(role)) {
    return { shifts: false, stockAdjustments: false };
  }
  return { shifts: role !== 'dispatcher', stockAdjustments: role !== 'driver' };
}

/** The distributors the profile says the account founded; nothing for a missing profile. */
export function ownedDistributorIdsOf(profile: JsonRecord | null): string[] {
  const owned = profile?.ownedDistributorIds;
  if (!Array.isArray(owned)) return [];
  return owned.filter((id): id is string => typeof id === 'string');
}

const INTERNAL: ReadonlySet<string> = new Set(INTERNAL_FIELDS);

/** The stored fields without those that only tie documents together for the rules. */
export function withoutInternalFields(data: JsonRecord): JsonRecord {
  return Object.fromEntries(Object.entries(data).filter(([field]) => !INTERNAL.has(field)));
}

const timeOf = (record: StoredRecord, field: string): number => {
  const value = record.data[field];
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? 0 : time;
};

/** The `limit` most recent records by `timeField` (ISO text), newest first; undated last. */
export function keepMostRecent<T>(
  records: readonly T[],
  options: { limit: number; timeOf: (record: T) => number },
): Capped<T> {
  const newestFirst = [...records].sort(
    (left, right) => options.timeOf(right) - options.timeOf(left),
  );
  return { items: newestFirst.slice(0, options.limit), hasMore: records.length > options.limit };
}

/** `keepMostRecent` for stored records dated by one field. */
export function keepMostRecentRecords(
  records: readonly StoredRecord[],
  timeField: string,
  limit: number,
): Capped<StoredRecord> {
  return keepMostRecent(records, { limit, timeOf: (record) => timeOf(record, timeField) });
}

/** The orders that go in the file: the most recent ones up to the cap (provisional decision). */
export function capOrders(
  orders: readonly StoredRecord[],
  limit: number = EXPORT_ORDER_LIMIT,
): Capped<StoredRecord> {
  return keepMostRecentRecords(orders, 'createdAt', limit);
}

const recordJson = ({ path, data }: StoredRecord): JsonRecord => ({
  path,
  ...withoutInternalFields(data),
});

const optionalJson = (data: JsonRecord | null): JsonRecord | null =>
  data === null ? null : withoutInternalFields(data);

const CANCELLED = 'cancelled' satisfies OrderStatus;

/**
 * A log entry of an order. Its note only on the change to `cancelled` (provisional decision):
 * the reason the customer's own screen shows; any other note is the staff's.
 */
export function logEntryJson(
  entry: StoredRecord,
  notesOnlyOnCancel: boolean = EXPORT_LOG_NOTES_ONLY_ON_CANCEL,
): JsonRecord {
  const json = recordJson(entry);
  if (!notesOnlyOnCancel || json.to === CANCELLED || !('note' in json)) return json;
  const { note: _note, ...withoutNote } = json;
  return withoutNote;
}

const orderJson = (entry: ExportedOrder): JsonRecord => ({
  ...recordJson(entry.order),
  contact: entry.contact && recordJson(entry.contact),
  history: entry.history.map((log) => logEntryJson(log)),
  rating: entry.rating && recordJson(entry.rating),
});

const FOREIGN_CONTROL: ReadonlySet<string> = new Set(FOREIGN_CONTROL_FIELDS);

/** The control without the uid of the platform admin who approved it: another person's code. */
const withoutForeignUids = (control: JsonRecord | null): JsonRecord | null =>
  control &&
  Object.fromEntries(Object.entries(control).filter(([field]) => !FOREIGN_CONTROL.has(field)));

const foundedJson = (founded: FoundedDistributor): JsonRecord => ({
  distributorId: founded.distributorId,
  publicProfile: optionalJson(founded.publicProfile),
  control: founded.control && withoutForeignUids(optionalJson(founded.control)),
  privateSettings: optionalJson(founded.privateSettings),
  reviewNote: optionalJson(founded.reviewNote),
});

const CAP_OF: Record<CappedSection, number> = {
  orders: EXPORT_ORDER_LIMIT,
  shifts: EXPORT_STAFF_RECORD_LIMIT,
  shiftSettlements: EXPORT_STAFF_RECORD_LIMIT,
  stockAdjustments: EXPORT_STAFF_RECORD_LIMIT,
};

/** What the file says about lists cut at their cap; empty when none was. */
export function truncationNotices(source: AccountExportSource): string[] {
  const sections: CappedSection[] = ['orders', 'shifts', 'shiftSettlements', 'stockAdjustments'];
  return sections
    .filter((section) => source[section].hasMore)
    .map((section) => truncationNotice(section, CAP_OF[section]));
}

/** The downloaded document: the person's data, what was cut and what is not in it. */
export function buildAccountExport(source: AccountExportSource, exportedAt: Date): JsonRecord {
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: exportedAt.toISOString(),
    uid: source.uid,
    notices: truncationNotices(source),
    notIncluded: [...NOT_INCLUDED],
    fullCopy: FULL_COPY_NOTE,
    signInAccount: source.signInAccount,
    profile: optionalJson(source.profile),
    addresses: source.addresses.map(recordJson),
    legalAcceptances: source.legalAcceptances.map(recordJson),
    memberships: source.memberships.map(recordJson),
    isPlatformAdmin: source.isPlatformAdmin,
    foundedDistributors: source.foundedDistributors.map(foundedJson),
    orders: source.orders.items.map(orderJson),
    liveOrders: source.liveOrders.map(recordJson),
    shifts: source.shifts.items.map(recordJson),
    driverShiftPointers: source.driverShiftPointers.map(recordJson),
    shiftSettlements: source.shiftSettlements.items.map(recordJson),
    stockAdjustments: source.stockAdjustments.items.map(recordJson),
  };
}

/** `hornilla-mis-datos-2026-12-29.json`: the day in Peru when it was downloaded. */
export function exportFileName(now: Date): string {
  return `hornilla-mis-datos-${reportDayOf(now)}.json`;
}

/** The text of the file: indented to be readable, ending with a new line. */
export function serializeAccountExport(document: JsonRecord): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}
