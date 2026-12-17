import type { GeoPoint } from '../geo/distance';
import type { LegalAcceptance } from '../legal/versions';

export const DISTRIBUTOR_STATUSES = ['trial', 'active', 'pastDue', 'suspended'] as const;
export type DistributorStatus = (typeof DISTRIBUTOR_STATUSES)[number];

export const MEMBER_ROLES = ['owner', 'dispatcher', 'driver'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Roles that manage the office side (orders board, staff list). */
export const OFFICE_ROLES = ['owner', 'dispatcher'] as const satisfies readonly MemberRole[];

/** Opening hours: the same window on every listed day. `days` uses 0 = Sunday … 6 = Saturday. */
export interface Schedule {
  days: number[];
  opensAt: string;
  closesAt: string;
}

/**
 * Public document `/distributors/{d}`: while it takes orders anyone can read every field,
 * signed in or not, so it holds only what a customer needs to find the business and order from
 * it. Nothing about the plan, the trial or the founder lives here (PLAN 2.9): see
 * `DistributorControl`. While it does not take orders (not approved yet, suspended, trial over)
 * only its staff and platform admins can read it (PLAN 2.11).
 */
export interface PublicDistributor {
  id: string;
  name: string;
  slug: string;
  contactPhone: string;
  whatsapp: string;
  addressLine: string;
  plant: GeoPoint;
  coverageRadiusKm: number;
  brandColor: string;
  /**
   * Whether the distributor takes orders: it may operate and its listing was approved (see
   * `isOpenToPublic`). Derived from the control document by whoever changes it; it can lag
   * behind an expired trial until the staff or a platform admin opens the panel.
   * The security rules never trust it: they read the control document.
   */
  acceptingOrders: boolean;
  schedule: Schedule;
  maxCylindersPerOrder: number;
  /** Denormalised from the catalogue for the search page. */
  brands: string[];
  /** Cheapest active product, for "desde S/ …" in the search page; null until there is a catalogue. */
  priceFromCents: number | null;
  /**
   * Weight of the product that "desde" price belongs to ("Recarga 10 kg desde S/ 48.00"),
   * written with it from the catalogue; null when there is no price, and in profiles older than
   * the field (PLAN §11, 2026-10-15).
   */
  priceFromWeightKg: number | null;
  /**
   * Link to the distributor's virtual complaints book (Libro de Reclamaciones), `https://` only
   * (`isComplaintsBookUrl`); null when it gave none. The owner edits it without a new review: it
   * does not identify the business.
   */
  complaintsBookUrl: string | null;
  /**
   * The mobile number customers pay to with Yape or Plin (PLAN 5.4, user 2026-12-15): public like
   * the contact phone; the driver shows it when collecting and the customer sees it in its order.
   * Null when the distributor gave none, and in profiles older than the field. Part of the
   * identity (`IDENTITY_FIELDS`): changing it sends the listing back to review, so a swapped
   * number cannot divert payments unseen.
   */
  yapePlinPhone: string | null;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Control document `/distributors/{d}/private/control`: where the distributor stands with the
 * platform. Readable by its staff and by platform admins only; the security rules read it to
 * decide whether the distributor is writable.
 */
export interface DistributorControl {
  /** Opaque account id of the founder; immutable. */
  ownerUid: string;
  status: DistributorStatus;
  trialEndsAt: Date;
  /**
   * Whether a platform admin approved showing this distributor to the public (PLAN 2.11). False
   * from the founding until the approval, and again whenever the owner changes the name or a
   * phone. Only a platform admin sets it to true. False in documents older than the field.
   */
  listingApproved: boolean;
  /** When and by which platform admin it was approved; null while it is not. */
  approvedAt: Date | null;
  approvedBy: string | null;
  /**
   * When a platform admin left a note asking the owner to correct something; null when there is
   * no note. Every account that reads the control document sees it; the text of the note lives
   * apart (`private/review`) and only the founder and platform admins read it (PLAN 3.2).
   */
  reviewNoteAt: Date | null;
  /**
   * The text of that note, only where the account may read it (the founder, a platform admin);
   * null otherwise, and when there is no note. Use `hasReviewNote` to know whether there is one.
   * A control document older than PLAN 3.2 may carry the text itself.
   */
  reviewNote: string | null;
  /**
   * When the owner last answered that note with a correction (of the verification data or of
   * the public profile). Only exists next to a note; the rules stamp it with server time and
   * remove it when a platform admin decides again. Null otherwise.
   */
  correctedAt: Date | null;
  /**
   * Copies of the public name and link, so the platform lists read one document per distributor.
   * The rules only accept them equal to the public profile. Null in documents older than them.
   */
  distributorName: string | null;
  slug: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * `/distributors/{d}/private/review`: the text of the note a platform admin left, stamped with
 * the same server time as the control document's `reviewNoteAt` (PLAN 3.2). The founder and
 * platform admins only.
 */
export interface ReviewNoteDocument {
  note: string;
  writtenAt: Date;
}

/** The distributor as its own staff sees it: the public profile plus its control data. */
export interface Distributor extends PublicDistributor {
  ownerUid: string;
  status: DistributorStatus;
  trialEndsAt: Date;
  listingApproved: boolean;
  reviewNoteAt: Date | null;
  /** Only for the founder (see `DistributorControl.reviewNote`). */
  reviewNote: string | null;
  correctedAt: Date | null;
}

export const DISTRIBUTOR_PLANS = ['trial'] as const;
export type DistributorPlan = (typeof DISTRIBUTOR_PLANS)[number];

/**
 * Private document `/distributors/{d}/private/settings`: the founder and platform admins only
 * (not even a co-owner: it holds the founder's own contact data and the tax number).
 */
export interface DistributorPrivateSettings {
  ownerUid: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string;
  plan: DistributorPlan;
  /**
   * Business verification data declared at founding (PLAN 2.11): RUC, registered name and record
   * number in the Registro de Hidrocarburos. Empty in documents older than the fields.
   */
  taxId: string;
  legalName: string;
  hydrocarbonsRegistry: string;
  /** The founder accepted the terms when founding. Null only in documents older than the field. */
  terms: LegalAcceptance | null;
  /** When the founder declared it may represent the business and that it may sell GLP. */
  authorityDeclaredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Member {
  uid: string;
  distributorId: string;
  role: MemberRole;
  active: boolean;
  displayName: string;
  /**
   * Name of the distributor, copied here so the selector needs no extra read (PLAN 2.9). Empty
   * in a document older than the field.
   */
  distributorName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  phone: string | null;
  /** Maintained by the creation batch and checked by the rules; caps distributors per account. */
  ownedDistributorIds: string[];
  /** Null only in documents older than the field: check with `needsTermsAcceptance`. */
  terms: LegalAcceptance | null;
  /** Acceptance of the privacy policy; null only in documents older than the field. */
  privacy: LegalAcceptance | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Address {
  id: string;
  label: string;
  addressLine: string;
  reference: string;
  location: GeoPoint;
  createdAt: Date;
  updatedAt: Date;
}
