import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
  ButtonLink,
} from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';
import { useSeemsSignedIn } from '@/lib/session-hint';
import { cn } from '@/lib/utils';

/** Reloads the page: what "Reintentar" does when a whole screen failed. */
const reload = () => window.location.reload();

// On a phone the ways on stack, a finger wide. On a desktop "Reintentar" keeps the width of
// "Reintentando…" from the start: growing once pressed would move the button next to it.
const STACKED = 'w-full sm:w-auto';
const RETRY_WIDTH = 'sm:min-w-56';

type RetryButtonProps = {
  label?: string;
  /** What it says once pressed, while the page reloads. */
  busyLabel?: string;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Replaces the desktop width it keeps, for another size or another busy label. */
  className?: string;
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
  variant = 'primary',
  size = 'lg',
  className,
}: RetryButtonProps) {
  const [isBusy, setBusy] = useState(false);
  const press = () => {
    if (isBusy) return;
    setBusy(true);
    onClick();
  };
  const Icon = isBusy ? LoaderCircle : RefreshCw;
  return (
    <Button
      variant={variant}
      size={size}
      className={cn(STACKED, RETRY_WIDTH, className)}
      aria-busy={isBusy || undefined}
      onClick={press}
    >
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
  // The session may answer after the screen shows: the label follows it.
  const isSignedIn = useSeemsSignedIn();
  return (
    <ButtonLink
      to={isSignedIn ? ROUTES.appEntry : ROUTES.home}
      reloadDocument
      variant="line"
      size="lg"
      className={STACKED}
    >
      {isSignedIn ? 'Ir a mi inicio' : label}
    </ButtonLink>
  );
}
