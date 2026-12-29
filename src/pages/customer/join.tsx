import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ROLE_LABELS } from '@/components/layout/role-labels';
import { areaForRole } from '@/domain/auth/access';
import { InviteNotFoundError } from '@/domain/staff/errors';
import { parseInviteFragment } from '@/domain/staff/invite';
import type { MemberRole } from '@/domain/tenancy/types';
import { useAccount } from '@/features/account/account-context';
import { joinWithInvite } from '@/features/staff/staff-actions';
import { describeJoinError } from '@/features/staff/staff-messages';
import { useInvite } from '@/features/staff/use-staff';
import { rememberDistributor } from '@/features/tenancy/selection-storage';
import { dropAddressFragment, keepFragmentOnReload } from '@/lib/address-fragment';
import { focusHeadingWhenShown } from '@/lib/focus-heading';
import { usePageTitle } from '@/lib/page-title';
import { AREA_HOME } from '@/lib/routes';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { JoinCard } from './join-card';
import { JoinEntering, PANEL_HEADING_WAIT_MS } from './join-entering';
import { JoinFrame, JoinSkeleton } from './join-frame';
import { isInvitationRefusal } from './join-copy';
import { useKeptInviteHash } from './join-link';
import { BrokenLink, JoinRefused } from './join-stop';
import { InviteUnread } from './join-unread';
import { panelOf, refusalOf, useJoinFailure } from './use-join-failure';

/**
 * `/unirme` (PLAN 3.2): the screen an invitation link opens. The link carries the distributor
 * and the code in its fragment, which never reaches a server and is never stored: the guards
 * hand it on through the sign-in and the terms step. Once here, the page keeps it in memory and
 * takes it out of the address bar (PLAN §11, 2026-10-16). It shows where and as what the account is
 * invited, or why it cannot be used; after joining, the account lands on the area of its new
 * role with that distributor selected.
 */
export function JoinPage() {
  usePageTitle('Invitación');
  const { hash } = useLocation();
  const linkHash = useKeptInviteHash();
  const ref = useMemo(() => parseInviteFragment(linkHash), [linkHash]);
  useEffect(() => {
    if (hash !== '') dropAddressFragment();
  }, [hash]);
  // "Actualizar" of a new version reloads the page: the code goes back to the address first.
  useEffect(() => keepFragmentOnReload(linkHash), [linkHash]);
  const invite = useInvite(ref);
  const { session, profile, current } = useAccount();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [now] = useState(() => new Date());
  // A refusal about the invitation takes the screen like the same refusal found on arrival. It
  // belongs to the invitation it was tried on: another link opened in this tab starts clean.
  const [failure, setFailure] = useJoinFailure(isOnline, linkHash);
  // Joined, and on the way to the new panel: this screen stays until its files arrive, and the
  // account read again is by then a member, which it must not answer as a refusal.
  const [panelPath, setPanelPath] = useState<string | null>(null);

  const enter = (distributorId: string, role: MemberRole) => {
    if (current.status === 'ready') current.select(distributorId);
    else rememberDistributor(session.uid, distributorId);
    // The new membership is confirmed on the server if the read does not bring it: another tab
    // may be reading the memberships at the same moment (PLAN §11, 2026-12-28).
    if (current.status === 'ready' || current.status === 'none') {
      current.reloadExpecting(distributorId);
    }
    // The panel's heading takes the focus once it is on screen, as after any route change.
    focusHeadingWhenShown(PANEL_HEADING_WAIT_MS);
    void navigate(AREA_HOME[areaForRole(role)], { replace: true });
  };

  if (!ref) {
    return (
      <JoinFrame explains={false}>
        <BrokenLink />
      </JoinFrame>
    );
  }
  const memberships =
    current.status === 'ready' || current.status === 'none' ? current.memberships : null;
  if (invite.status === 'error') {
    return (
      <JoinFrame explains={false}>
        <InviteUnread isOnline={isOnline} error={invite.error} onRetry={invite.reload} />
      </JoinFrame>
    );
  }
  if (panelPath || invite.status !== 'ready' || memberships === null) {
    return (
      <JoinFrame>{panelPath ? <JoinEntering panelPath={panelPath} /> : <JoinSkeleton />}</JoinFrame>
    );
  }

  const found = invite.data;
  const member = memberships.find((membership) => membership.distributorId === ref.distributorId);
  const refusal =
    (failure && isInvitationRefusal(failure) ? failure : null) ??
    refusalOf(found, member, { uid: session.uid, email: session.email ?? '' }, now);
  if (refusal || !found) {
    const panel = panelOf(member, failure, found);
    return (
      <JoinFrame explains={false}>
        <JoinRefused
          linkHash={linkHash}
          refusal={refusal ?? new InviteNotFoundError()}
          distributorName={found?.distributorName ?? null}
          email={session.email}
          onEnter={panel ? () => enter(ref.distributorId, panel.role) : undefined}
        />
      </JoinFrame>
    );
  }

  const join = () => {
    // "Unirme" stays focusable without a connection (`aria-disabled`): the press is ignored here.
    if (!isOnline) return;
    void run(async () => {
      setFailure(null);
      try {
        const joined = await joinWithInvite(ref, session);
        toast.success(`Te uniste a ${found.distributorName} como ${ROLE_LABELS[joined.role]}.`);
        setPanelPath(AREA_HOME[areaForRole(joined.role)]);
        enter(joined.distributorId, joined.role);
      } catch (error) {
        setFailure(error instanceof Error ? error : new Error(String(error)));
      }
    });
  };

  return (
    <JoinFrame>
      <JoinCard
        invite={found}
        linkHash={linkHash}
        you={{ name: profile?.displayName ?? session.displayName ?? '', email: session.email }}
        isRunning={isRunning}
        isOnline={isOnline}
        error={failure ? describeJoinError(failure) : undefined}
        onJoin={join}
      />
    </JoinFrame>
  );
}
