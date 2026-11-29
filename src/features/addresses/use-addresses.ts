import type { Address } from '../../domain/tenancy/types';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useRefreshOnReturn } from '../../lib/use-refresh-on-return';
import { listAddresses } from '../auth/auth-actions';

/** Oldest first, so the list keeps its order when one is edited. */
export const sortAddresses = (addresses: readonly Address[]): Address[] =>
  [...addresses].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );

/**
 * The addresses of the signed-in account (PLAN 4.1), at most ten. Not live: read when the screen
 * opens and each time the person comes back to it; call `reload()` after a write. Cost per
 * load: one read per address (one when there is none) plus 1 by the rules.
 */
export function useAddresses(uid: string): ReloadableResource<Address[]> {
  const addresses = useAsyncResource(`addresses:${uid}`, async () =>
    sortAddresses(await listAddresses(uid)),
  );
  useRefreshOnReturn(addresses.reload, true);
  return addresses;
}
