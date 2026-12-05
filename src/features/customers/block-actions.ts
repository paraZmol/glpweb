import {
  blockCustomer,
  listBlockedCustomers,
  unblockCustomer,
} from '../../data/blocked-customers-repo';
import { listOrderContacts } from '../../data/orders-repo';
import {
  type BlockedCustomer,
  blockRefusal,
  CustomerBlockError,
  normalizeBlockReason,
  unblockRefusal,
} from '../../domain/customers/blocking';
import type { OrderContact } from '../../domain/orders/contact';
import type { Order } from '../../domain/orders/order';
import type { MemberRole } from '../../domain/tenancy/types';

// Blocking an account at a distributor (PLAN 4.4, user's decision of 2026-12-05). The office
// decides from an app order; the account is never told, its next app order is refused.

/** Who acts: the signed-in member of the office. */
export interface OfficeActor {
  uid: string;
  role: MemberRole;
}

export interface BlockFromOrder {
  distributorId: string;
  /** The order it is decided from: an app order (a phone order has no account). */
  order: Pick<Order, 'id' | 'customerUid'>;
  actor: OfficeActor;
  /** What the person typed; empty for none. For the staff only. */
  reasonText: string;
}

/**
 * Blocks the account of an app order at this distributor, also while read-only. Throws
 * `CustomerBlockError` (`notAllowed` for a driver, `noAccount` for a phone order,
 * `invalidReason`) before writing anything, then `PermissionDeniedError` or `OfflineError`.
 */
export async function blockOrderCustomer(input: BlockFromOrder): Promise<void> {
  const reason = normalizeBlockReason(input.reasonText);
  const { customerUid } = input.order;
  const refusal = blockRefusal({ role: input.actor.role, customerUid, reason });
  if (refusal || customerUid === null) throw new CustomerBlockError(refusal ?? 'noAccount');
  await blockCustomer({
    distributorId: input.distributorId,
    customerUid,
    orderId: input.order.id,
    blockedBy: input.actor.uid,
    reason,
  });
}

/**
 * Lets the account order from the app again, only while the distributor is `writable`. Throws
 * `CustomerBlockError` (`notAllowed`, `readOnly`), `PermissionDeniedError` or `OfflineError`.
 */
export async function unblockAccount(
  distributorId: string,
  customerUid: string,
  actor: OfficeActor,
  writable: boolean,
): Promise<void> {
  const refusal = unblockRefusal(actor.role, writable);
  if (refusal) throw new CustomerBlockError(refusal);
  await unblockCustomer(distributorId, customerUid);
}

/** A blocked account with who it is, from the contact of the order it was decided from. */
export interface BlockedAccount {
  block: BlockedCustomer;
  /** Null once the account was deleted (its contacts go with it) or if it cannot be read. */
  contact: OrderContact | null;
}

/**
 * The blocked accounts, latest first, each with the contact of its order (name, phone). Cost:
 * one read per block and one per contact (one query per 30), plus 1 by the rules per query.
 */
export async function listBlockedAccounts(distributorId: string): Promise<BlockedAccount[]> {
  const blocks = await listBlockedCustomers(distributorId);
  if (blocks.length === 0) return [];
  const contacts = await listOrderContacts(
    distributorId,
    blocks.map((block) => block.orderId),
  );
  const byOrder = new Map(contacts.map((contact) => [contact.orderId, contact]));
  return blocks.map((block) => ({ block, contact: byOrder.get(block.orderId) ?? null }));
}
