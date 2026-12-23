import { useState } from 'react';
import { AlreadyMemberError } from '@/domain/staff/errors';
import type { Invite } from '@/domain/staff/invite';
import { OfflineError } from '@/domain/tenancy/errors';
import type { Member, MemberRole } from '@/domain/tenancy/types';

/**
 * A refusal of the attempt itself (another account used the invitation a moment before, it was
 * withdrawn meanwhile, there was no connection). "No hay conexión" goes when the connection comes
 * back: "Unirme" is enabled again then, and the refusal would speak of a moment that is over.
 */
export function useJoinFailure(isOnline: boolean) {
  const [failure, setFailure] = useState<Error | null>(null);
  const [wasOnline, setWasOnline] = useState(isOnline);
  if (wasOnline !== isOnline) {
    setWasOnline(isOnline);
    if (isOnline && failure instanceof OfflineError) setFailure(null);
  }
  return [failure, setFailure] as const;
}

/**
 * Where "Ir a mi panel" leads, or null when there is no panel to enter: the membership this tab
 * read, or, when it learnt of it only by trying to join again (another tab joined first, so its
 * own list is older), the role of the invitation that tab used.
 */
export function panelOf(
  member: Member | undefined,
  failure: Error | null,
  invite: Invite | null,
): { role: MemberRole } | null {
  if (member) return member.active ? member : null;
  if (failure instanceof AlreadyMemberError && failure.isActive && invite) {
    return { role: invite.role };
  }
  return null;
}
