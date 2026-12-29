import { useCallback, useState } from 'react';
import { listMyMemberships, readMyMembershipOnServer } from '../../data/distributors-repo';
import {
  hasMembershipIn,
  sortMemberships,
  withConfirmedMembership,
} from '../../domain/tenancy/membership';
import type { Member } from '../../domain/tenancy/types';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useSignedInSession } from '../auth/use-session';

export type MyMemberships = ReloadableResource<Member[]> & {
  /**
   * Reads them again knowing the account now belongs to `distributorId` (it has just joined or
   * founded it): if the read does not bring that membership, it is confirmed on the server.
   */
  reloadExpecting: (distributorId: string) => void;
};

/** What to confirm on the server, for whom: the account may change under the open app. */
interface Expected {
  uid: string;
  distributorId: string;
}

/**
 * The read, plus the expected membership confirmed on the server when the read lacks it: with
 * the cache shared between tabs, the read can come back without a membership created a moment
 * ago, as if the server had said so (see `readMyMembershipOnServer`).
 */
async function loadMemberships(uid: string, expected: Expected | null): Promise<Member[]> {
  const read = await listMyMemberships(uid);
  const distributorId = expected?.uid === uid ? expected.distributorId : null;
  if (distributorId === null || hasMembershipIn(read, distributorId)) return sortMemberships(read);
  const confirmed = await readMyMembershipOnServer(distributorId, uid);
  return sortMemberships(withConfirmedMembership(read, confirmed));
}

/**
 * Every distributor the signed-in account belongs to, with its role there (owner first).
 * Includes deactivated memberships (`active: false`) so a screen can explain them. `idle` when
 * signed out; an empty list means "customer only". One read per membership, no listener: call
 * `reloadExpecting()` after founding a distributor or accepting an invitation (1 more read when
 * the list comes back without it), `reload()` otherwise.
 */
export function useMyMemberships(): MyMemberships {
  const uid = useSignedInSession()?.uid ?? null;
  const [expected, setExpected] = useState<Expected | null>(null);
  const resource = useAsyncResource(uid, () => loadMemberships(uid ?? '', expected));
  const { reload } = resource;
  const reloadExpecting = useCallback(
    (distributorId: string) => {
      if (uid !== null) setExpected({ uid, distributorId });
      reload();
    },
    [uid, reload],
  );
  return { ...resource, reloadExpecting };
}
