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

/**
 * The read, plus the membership in `expectedDistributorId` confirmed on the server when the read
 * lacks it: with the cache shared between tabs, the read can come back without a membership
 * created a moment ago, as if the server had said so (see `readMyMembershipOnServer`).
 * When the confirmation cannot reach the server (`OfflineError`, also past its deadline) that
 * failure is thrown: the list read is known to lack the account's new role, and shown as it
 * came the panel would answer "not for your account" until reloading. The screen offers
 * "Reintentar" instead (role-walker, 2026-12-29).
 */
export async function loadMemberships(
  uid: string,
  expectedDistributorId: string | null,
  sources: MembershipSources,
): Promise<Member[]> {
  const read = await sources.list(uid);
  if (expectedDistributorId === null || hasMembershipIn(read, expectedDistributorId)) {
    return sortMemberships(read);
  }
  const confirmed = await sources.confirmOnServer(expectedDistributorId, uid);
  return sortMemberships(withConfirmedMembership(read, confirmed));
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
 * Keeps the membership a screen said to expect (after joining or founding) until a load settles
 * it (the read brought it or the server answered): later reloads read as usual, with no extra
 * read. A load that fails keeps it, so that "Reintentar" confirms it.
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
      const memberships = await loadMemberships(uid, distributorId, sources);
      // Asked anew while this load ran: that one is still to be settled.
      if (expected === asked) expected = null;
      return memberships;
    },
  };
}
