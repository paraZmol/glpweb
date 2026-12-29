import { OfflineError } from '../../domain/tenancy/errors';
import {
  hasMembershipIn,
  sortMemberships,
  withConfirmedMembership,
} from '../../domain/tenancy/membership';
import type { Member } from '../../domain/tenancy/types';

/** Where the memberships come from: the usual read, and the confirmation on the server. */
export interface MembershipSources {
  list: (uid: string) => Promise<Member[]>;
  confirmOnServer: (distributorId: string, uid: string) => Promise<Member | null>;
}

export interface LoadedMemberships {
  memberships: Member[];
  /**
   * True when nothing is left to confirm: the read brought the expected membership, the server
   * answered for it, or none was expected. False only when the confirmation could not reach the
   * server, so that the next read tries again.
   */
  isSettled: boolean;
}

/**
 * The read, plus the membership in `expectedDistributorId` confirmed on the server when the read
 * lacks it: with the cache shared between tabs, the read can come back without a membership
 * created a moment ago, as if the server had said so (see `readMyMembershipOnServer`). Without a
 * connection (or past its deadline) the confirmation gives up and the read stands as it came.
 */
export async function loadMemberships(
  uid: string,
  expectedDistributorId: string | null,
  sources: MembershipSources,
): Promise<LoadedMemberships> {
  const read = await sources.list(uid);
  if (expectedDistributorId === null || hasMembershipIn(read, expectedDistributorId)) {
    return { memberships: sortMemberships(read), isSettled: true };
  }
  try {
    const confirmed = await sources.confirmOnServer(expectedDistributorId, uid);
    return {
      memberships: sortMemberships(withConfirmedMembership(read, confirmed)),
      isSettled: true,
    };
  } catch (error) {
    if (!(error instanceof OfflineError)) throw error;
    return { memberships: sortMemberships(read), isSettled: false };
  }
}

/** What to confirm on the server, for whom: the account may change under the open app. */
interface Expected {
  uid: string;
  distributorId: string;
}

export interface MembershipLoader {
  /** The next loads for `uid` confirm `distributorId` if the read lacks it, until settled. */
  expect: (uid: string, distributorId: string) => void;
  /** Loads the memberships of `uid`, consuming the expectation once it is settled. */
  load: (uid: string) => Promise<Member[]>;
}

/**
 * Keeps the membership a screen said to expect (after joining or founding) for the next load
 * only: once that load settles it, later reloads read as usual, with no extra read. One that
 * could not reach the server keeps it, so that "Reintentar" confirms it.
 */
export function membershipLoader(sources: MembershipSources): MembershipLoader {
  let expected: Expected | null = null;
  return {
    expect: (uid, distributorId) => {
      expected = { uid, distributorId };
    },
    load: async (uid) => {
      const asked = expected;
      const distributorId = asked?.uid === uid ? asked.distributorId : null;
      const loaded = await loadMemberships(uid, distributorId, sources);
      // Asked anew while this load ran: that one is still to be settled.
      if (loaded.isSettled && expected === asked) expected = null;
      return loaded.memberships;
    },
  };
}
