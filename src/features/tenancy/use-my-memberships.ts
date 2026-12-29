import { useCallback, useState } from 'react';
import { listMyMemberships, readMyMembershipOnServer } from '../../data/distributors-repo';
import type { Member } from '../../domain/tenancy/types';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { useSignedInSession } from '../auth/use-session';
import { membershipLoader } from './memberships-load';

export type MyMemberships = ReloadableResource<Member[]> & {
  /**
   * Reads them again knowing the account now belongs to `distributorId` (it has just joined or
   * founded it): if the read does not bring that membership, it is confirmed on the server.
   */
  reloadExpecting: (distributorId: string) => void;
};

const newLoader = () =>
  membershipLoader({ list: listMyMemberships, confirmOnServer: readMyMembershipOnServer });

/**
 * Every distributor the signed-in account belongs to, with its role there (owner first).
 * Includes deactivated memberships (`active: false`) so a screen can explain them. `idle` when
 * signed out; an empty list means "customer only". One read per membership, no listener: call
 * `reloadExpecting()` after founding a distributor or accepting an invitation (1 more read, once,
 * when the list comes back without it), `reload()` otherwise.
 */
export function useMyMemberships(): MyMemberships {
  const uid = useSignedInSession()?.uid ?? null;
  const [loader] = useState(newLoader);
  const resource = useAsyncResource(uid, () => loader.load(uid ?? ''));
  const { reload } = resource;
  const reloadExpecting = useCallback(
    (distributorId: string) => {
      if (uid !== null) loader.expect(uid, distributorId);
      reload();
    },
    [uid, loader, reload],
  );
  return { ...resource, reloadExpecting };
}
