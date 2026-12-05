import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ErrorFrame } from '@/components/errors/error-frame';
import { type Audience, ForbiddenScreen } from '@/components/errors/forbidden-screen';
import { ErrorState } from '@/components/common/state-views';
import { type AccessGate, decideAccess } from '@/domain/auth/access';
import { accessInputFor } from '@/features/account/access-input';
import { withdrawnAccessOf, withdrawnNoticeOf } from '@/features/account/access-withdrawn';
import { type AccountGateValue, useAccountGate } from '@/features/account/account-context';
import { signOut } from '@/features/auth/auth-actions';
import {
  AREA_HOME,
  destinationOf,
  destinationState,
  ROUTES,
  signInPathFrom,
  withFragment,
} from '@/lib/routes';
import { AreaLoading } from './area-loading';
import { UnconfirmedEmail } from './unconfirmed-email';

const DENIED_TOAST_ID = 'access-denied';
/** Losing the access is news that needs reading: it stays longer and can be closed. */
const WITHDRAWN_NOTICE_MS = 12_000;
/** Told to the sign-in screen through the navigation state, so it can explain the detour. */
export const SIGN_IN_REQUIRED = 'signInRequired';

/**
 * Leaves an area the account lost its access to, saying why (never a blank page): the
 * distributor switched the account off (PLAN 3.2). Any other "not for your account" is the
 * 403 screen (PLAN 4.7), which stays on the address instead of redirecting.
 */
function WithdrawnRedirect({ to, from }: { to: string; from: string }) {
  useEffect(() => {
    toast.warning(withdrawnNoticeOf(from), {
      id: DENIED_TOAST_ID,
      duration: WITHDRAWN_NOTICE_MS,
      closeButton: true,
    });
  }, [from]);
  return <Navigate to={to} replace />;
}

const GATE_AUDIENCE: Partial<Record<AccessGate, Audience>> = {
  driver: 'driver',
  office: 'office',
  platform: 'platform',
};

function reloadAll(account: AccountGateValue) {
  account.profile.reload();
  account.platformAdmin.reload();
  if (account.current.status === 'error') account.current.reload();
}

function AccessError({ account }: { account: AccountGateValue }) {
  return (
    <div className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
      <ErrorState
        title="No pudimos cargar tu cuenta."
        description="Puede ser la conexión. Tus datos siguen guardados: vuelve a intentar en un momento."
        onRetry={() => reloadAll(account)}
        secondaryAction={
          <Button variant="line" onClick={() => void signOut()}>
            Cerrar sesión
          </Button>
        }
      />
    </div>
  );
}

/**
 * Guard of a group of routes (PLAN 2.4). The decision is `decideAccess`, a pure function with
 * its own tests; this component only turns it into a skeleton, a redirect or the screen.
 * It hides screens, nothing more: the security rules are what protects the data.
 */
export function RequireAccess({ gate }: { gate: AccessGate }) {
  const account = useAccountGate();
  const location = useLocation();
  const decision = decideAccess(accessInputFor(gate, account));

  const from = `${location.pathname}${location.search}`;
  const isPendingStep = gate === 'acceptTerms';

  if (decision.kind === 'wait') return <AreaLoading />;
  if (decision.kind === 'error') return <AccessError account={account} />;
  if (decision.kind === 'allow') return <Outlet />;
  if (decision.kind === 'unconfirmedEmail') return <UnconfirmedEmail />;
  if (decision.to === 'area') {
    const home = AREA_HOME[decision.area];
    if (decision.denied) {
      const withdrawnFrom = withdrawnAccessOf(gate, account);
      if (withdrawnFrom) return <WithdrawnRedirect to={home} from={withdrawnFrom} />;
      return (
        <ErrorFrame>
          <ForbiddenScreen audience={GATE_AUDIENCE[gate] ?? 'customer'} homeArea={decision.area} />
        </ErrorFrame>
      );
    }
    // A finished step goes on to where the account was heading before it (PLAN 2.11).
    const after = isPendingStep ? destinationOf(location.state) : null;
    return <Navigate to={after ?? home} replace />;
  }
  if (decision.to === 'acceptTerms') {
    // The destination rides along in the navigation state, from the screen that was asked for,
    // with its fragment (an invitation link keeps its code through the terms step, PLAN 3.2).
    const after = destinationState(withFragment(from, location.hash));
    return <Navigate to={ROUTES.acceptTerms} replace state={after} />;
  }
  return (
    <Navigate
      to={withFragment(signInPathFrom(from), location.hash)}
      replace
      state={{ notice: SIGN_IN_REQUIRED }}
    />
  );
}
