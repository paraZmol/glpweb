import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouteError } from 'react-router';
import { ErrorFrame } from '@/components/errors/error-frame';
import { LoadingRegion } from '@/components/common/skeleton';
import {
  BusyScreen,
  NewVersionScreen,
  OfflineScreen,
  PartFailedScreen,
  ServerErrorScreen,
} from '@/components/errors/failure-screens';
import { errorKindOf, type ErrorKind, isPartGone } from '@/lib/error-kind';
import { ICON_STROKE } from '@/lib/icons';
import { useDelayedFlag } from '@/lib/use-delayed-flag';
import { useOnlineStatus } from '@/lib/use-online-status';

const CHECKING = 'Revisando qué pasó';

/**
 * While the failed part is asked for again (up to a few seconds on a weak signal): after 300 ms,
 * what is going on, seen and not only heard (motion-system §2: never a blank screen).
 */
function CheckingNotice() {
  const isShown = useDelayedFlag(true);
  return (
    <LoadingRegion label={CHECKING} className="grid flex-1 place-items-center px-4 py-10">
      {isShown && (
        <p
          aria-hidden="true"
          className="flex items-center gap-3 text-lg font-semibold text-muted-foreground"
        >
          <LoaderCircle className="size-6 motion-safe:animate-spin" strokeWidth={ICON_STROKE} />
          {CHECKING}…
        </p>
      )}
    </LoadingRegion>
  );
}

function ScreenFor({ kind }: { kind: ErrorKind | 'checking' }) {
  if (kind === 'checking') return <CheckingNotice />;
  if (kind === 'busy') return <BusyScreen />;
  if (kind === 'partFailed') return <PartFailedScreen />;
  if (kind === 'offline') return <OfflineScreen />;
  if (kind === 'newVersion') return <NewVersionScreen />;
  return <ServerErrorScreen />;
}

/** What went wrong, for whoever builds the app. Never in a production build. */
function DevDetails({ error }: { error: unknown }) {
  if (!import.meta.env.DEV) return null;
  const text =
    error instanceof Error
      ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
      : String(error);
  return (
    <details className="mx-auto w-full max-w-7xl px-4 pb-10 text-sm text-muted-foreground lg:px-8">
      <summary className="cursor-pointer">Detalle para quien desarrolla</summary>
      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap">{text}</pre>
    </details>
  );
}

type Decision = { error: unknown; kind: ErrorKind; isChecked: boolean };

/**
 * The kind is decided by the connection at the moment of the failure and kept: when the signal
 * comes back, "Sin conexión" must stay as it is (its button retries), not turn into a new version.
 * A part that did not download online is checked once: only a file no longer published is a new
 * version; anything else may be the signal, and the screen says both (2026-12-23).
 */
function useKindWhenItFailed(error: unknown): ErrorKind | 'checking' {
  const isOnline = useOnlineStatus();
  const decide = (): Decision => ({ error, kind: errorKindOf(error, isOnline), isChecked: false });
  const [decided, setDecided] = useState(decide);
  let current = decided;
  if (decided.error !== error) {
    current = decide();
    setDecided(current);
  }
  const mustCheck = current.kind === 'partFailed' && !current.isChecked;
  useEffect(() => {
    if (!mustCheck) return undefined;
    let isLive = true;
    void isPartGone(error).then((isGone) => {
      if (isLive)
        setDecided({ error, kind: isGone ? 'newVersion' : 'partFailed', isChecked: true });
    });
    return () => {
      isLive = false;
    };
  }, [error, mustCheck]);
  return mustCheck ? 'checking' : current.kind;
}

/**
 * Shown when a screen cannot be drawn (PLAN 4.7): a part of the app that did not download (a new
 * version, no connection, or either), a service with no room left, or a plain failure. Each has its own
 * words; none shows the technical message to the person.
 */
export function RouteError() {
  const error = useRouteError();
  const kind = useKindWhenItFailed(error);
  return (
    <ErrorFrame>
      <ScreenFor kind={kind} />
      {kind === 'server' && <DevDetails error={error} />}
    </ErrorFrame>
  );
}
