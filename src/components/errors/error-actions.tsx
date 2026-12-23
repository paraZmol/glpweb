import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';
import { seemsSignedIn } from '@/lib/session-hint';
import { cn } from '@/lib/utils';

/** Reloads the page: what "Reintentar" does when a whole screen failed. */
const reload = () => window.location.reload();

type RetryButtonProps = {
  label?: string;
  /** What it says once pressed, while the page reloads. */
  busyLabel?: string;
  onClick?: () => void;
};

/**
 * The way on of a screen that failed whole. Once pressed it says so ("Reintentando…") until the
 * page goes: a reload can take seconds on a weak signal, and a button that does nothing visible
 * gets pressed again.
 */
export function RetryButton({
  label = 'Reintentar',
  busyLabel = 'Reintentando…',
  onClick = reload,
}: RetryButtonProps) {
  const [isBusy, setBusy] = useState(false);
  const press = () => {
    if (isBusy) return;
    setBusy(true);
    onClick();
  };
  const Icon = isBusy ? LoaderCircle : RefreshCw;
  return (
    <Button variant="primary" size="lg" aria-busy={isBusy || undefined} onClick={press}>
      <Icon
        aria-hidden="true"
        strokeWidth={ICON_STROKE}
        className={cn(isBusy && 'motion-safe:animate-spin')}
      />
      {isBusy ? busyLabel : label}
    </Button>
  );
}

/**
 * Home, reloading the address (not a client navigation): it also works when the router is broken.
 * For an account this tab has seen signed in, its own home (`/app` leads to the area of its role),
 * never the public front page.
 */
export function HomeLink({ label }: { label: string }) {
  const isSignedIn = seemsSignedIn();
  return (
    <ButtonLink
      to={isSignedIn ? ROUTES.appEntry : ROUTES.home}
      reloadDocument
      variant="line"
      size="lg"
    >
      {isSignedIn ? 'Ir a mi inicio' : label}
    </ButtonLink>
  );
}
