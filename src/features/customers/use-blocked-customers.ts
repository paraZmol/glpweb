import { getCustomerBlock } from '../../data/blocked-customers-repo';
import type { BlockedCustomer } from '../../domain/customers/blocking';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';
import { type BlockedAccount, listBlockedAccounts } from './block-actions';

// Owner and dispatcher only (PLAN 4.4). Not live: read when the screen opens and each time the
// person comes back to it; call `reload()` after blocking or unblocking. Pass null while the
// distributor or the account is not known.

/** The blocked accounts with who they are, latest first (up to 50). */
export function useBlockedAccounts(d: string | null): ReloadableResource<BlockedAccount[]> {
  const key = d && `blockedAccounts:${d}`;
  const blocked = useAsyncResource(key, () => listBlockedAccounts(d ?? ''));
  useRefreshOnReturn(blocked.reload, key !== null);
  return blocked;
}

/**
 * The block of the account of one order, or null: next to an app order, to offer "Bloquear" or
 * "Desbloquear". Pass null for a phone order (`customerUid: null`). Cost: 1 read, +1 by the rules.
 */
export function useCustomerBlock(
  d: string | null,
  customerUid: string | null,
): ReloadableResource<BlockedCustomer | null> {
  const key = d && customerUid && `customerBlock:${d}:${customerUid}`;
  return useAsyncResource(key, () => getCustomerBlock(d ?? '', customerUid ?? ''));
}
