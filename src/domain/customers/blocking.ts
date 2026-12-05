// Blocking an account at one distributor (PLAN 4.4, user's decision of 2026-12-05; §11). The
// owner or the dispatcher stops an account from ordering there from the app; phone orders,
// cancelling and rating are untouched, and other distributors know nothing of it.
// firebase/firestore.rules (`blockedCustomers`) holds the same conditions.
import { DomainError } from '../tenancy/errors';
import { isVisibleText } from '../tenancy/field-checks';
import type { MemberRole } from '../tenancy/types';

/** The optional reason, for the staff only. Same cap as the rules (`isVisibleText(…, 1, 200)`). */
export const BLOCK_REASON_MAX_LENGTH = 200;

/** A page of the list of blocked accounts: the rules cap 50. */
export const BLOCKED_CUSTOMERS_QUERY_LIMIT = 50;

/** Who blocks and unblocks, and reads the list. The driver never sees it. */
export const BLOCKER_ROLES = ['owner', 'dispatcher'] as const satisfies readonly MemberRole[];

/**
 * `distributors/{d}/blockedCustomers/{customerUid}`. The id is the uid of the account: the
 * rules find it with one `exists` when that account orders. No name, phone or address: the
 * order it was decided from (`orderId`, one of that account at that distributor) leads to its
 * contact, which the office already reads.
 */
export interface BlockedCustomer {
  customerUid: string;
  orderId: string;
  blockedBy: string;
  blockedAt: Date;
  reason: string | null;
}

export function canBlockCustomers(role: MemberRole): boolean {
  return (BLOCKER_ROLES as readonly MemberRole[]).includes(role);
}

/** Text the staff typed as a reason, trimmed; empty means none. */
export function normalizeBlockReason(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

export function isBlockReason(reason: string): boolean {
  return reason.length <= BLOCK_REASON_MAX_LENGTH && isVisibleText(reason);
}

export type BlockRefusal = 'notAllowed' | 'readOnly' | 'noAccount' | 'invalidReason';

export interface BlockAttempt {
  role: MemberRole;
  /** The account of the order it is decided from: null for a phone order. */
  customerUid: string | null;
  /** From `normalizeBlockReason`. */
  reason: string | null;
}

/**
 * Why the account cannot be blocked, or null. Blocking protects the distributor, so it does not
 * depend on whether it may write: it is allowed while read-only too, like withdrawing an
 * invitation (PLAN §11, 2026-12-05). A phone order has
 * no account to block: whoever calls is served or not by phone.
 */
export function blockRefusal({ role, customerUid, reason }: BlockAttempt): BlockRefusal | null {
  if (!canBlockCustomers(role)) return 'notAllowed';
  if (customerUid === null) return 'noAccount';
  if (reason !== null && !isBlockReason(reason)) return 'invalidReason';
  return null;
}

/**
 * Why the block cannot be lifted, or null. Lifting it opens the app to that account again: a
 * business write like any other, so not while read-only.
 */
export function unblockRefusal(role: MemberRole, writable: boolean): BlockRefusal | null {
  if (!canBlockCustomers(role)) return 'notAllowed';
  return writable ? null : 'readOnly';
}

export class CustomerBlockError extends DomainError {
  constructor(readonly reason: BlockRefusal) {
    super(`The account cannot be blocked or unblocked: ${reason}`);
  }
}
