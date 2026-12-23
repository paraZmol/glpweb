import { useState } from 'react';
import { AlreadyMemberError, InviteNotFoundError } from '@/domain/staff/errors';
import type { Invite } from '@/domain/staff/invite';
import { inviteRefusalFor, type Joiner } from '@/domain/staff/invite-input';
import { OfflineError } from '@/domain/tenancy/errors';
import type { Member, MemberRole } from '@/domain/tenancy/types';

/**
 * A refusal of the attempt itself (another account used the invitation a moment before, it was
 * withdrawn meanwhile, there was no connection). "No hay conexión" goes when the connection comes
 * back: "Unirme" is enabled again then, and the refusal would speak of a moment that is over. It
 * belongs to the invitation it was tried on (`linkHash`): another link opened in this tab starts
 * clean (role-walker, 2026-12-23).
 */
export function useJoinFailure(isOnline: boolean, linkHash: string) {
  const [attempt, setAttempt] = useState<{ linkHash: string; error: Error } | null>(null);
  const failure = attempt?.linkHash === linkHash ? attempt.error : null;
  const [wasOnline, setWasOnline] = useState(isOnline);
  if (wasOnline !== isOnline) {
    setWasOnline(isOnline);
    if (isOnline && failure instanceof OfflineError) setAttempt(null);
  }
  const setFailure = (error: Error | null) => setAttempt(error && { linkHash, error });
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

/** Why the account cannot use the invitation as it stands, or null when it can. */
export function refusalOf(
  invite: Invite | null,
  member: Member | undefined,
  joiner: Joiner,
  now: Date,
) {
  if (!invite) return new InviteNotFoundError();
  if (member) return new AlreadyMemberError(member.active);
  return inviteRefusalFor(invite, joiner, now);
}
