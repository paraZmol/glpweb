import { useRouteError } from 'react-router';
import { ErrorFrame } from '@/components/errors/error-frame';
import {
  BusyScreen,
  NewVersionScreen,
  OfflineScreen,
  ServerErrorScreen,
} from '@/components/errors/failure-screens';
import { errorKindOf, type ErrorKind } from '@/lib/error-kind';
import { useOnlineStatus } from '@/lib/use-online-status';

function ScreenFor({ kind }: { kind: ErrorKind }) {
  if (kind === 'busy') return <BusyScreen />;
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

/**
 * Shown when a screen cannot be drawn (PLAN 4.7): a part of the app that did not download (a new
 * version, or no connection), a service with no room left, or a plain failure. Each has its own
 * words; none shows the technical message to the person.
 */
export function RouteError() {
  const error = useRouteError();
  const kind = errorKindOf(error, useOnlineStatus());
  return (
    <ErrorFrame>
      <ScreenFor kind={kind} />
      {kind === 'server' && <DevDetails error={error} />}
    </ErrorFrame>
  );
}
