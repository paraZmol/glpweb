import type { CSSProperties } from 'react';
import { useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { ROUTES } from '@/lib/routes';
import { useIsDesktop } from '@/lib/use-media-query';

// Sonner reads its colours from these variables: every toast uses the tokens of the theme.
const TOKENS = {
  '--normal-bg': 'var(--card)',
  '--normal-text': 'var(--foreground)',
  '--normal-border': 'var(--border)',
  '--border-radius': 'var(--radius-lg)',
  '--width': '22.5rem',
} as CSSProperties;

const OFFSET = '1rem';
const ABOVE_BOTTOM_NAV = 'calc(var(--bottom-nav-height) + 0.75rem)';
const BELOW_TOP_CHROME = 'calc(var(--top-inset) + 1rem)';

/** The driver's screens keep their big buttons at the bottom, under the thumb. */
const isDriverScreen = (pathname: string) =>
  pathname === ROUTES.driverHome || pathname.startsWith(`${ROUTES.driverHome}/`);

/**
 * Container of the toasts (motion-system §5): they rise from the bottom on a phone, above the
 * bottom bar, and come in at the top right on desktop. On the driver's phone they come in at
 * the top: at the bottom they would land where the thumb just pressed (a touch leaves the
 * toast "hovered", so it stays open) and cover the next button. Show one with `toast`.
 */
export function AppToaster() {
  const isDesktop = useIsDesktop();
  const { pathname } = useLocation();
  const position = isDesktop
    ? 'top-right'
    : isDriverScreen(pathname)
      ? 'top-center'
      : 'bottom-center';
  return (
    <Toaster
      theme="system"
      position={position}
      offset={{ top: BELOW_TOP_CHROME, right: OFFSET, bottom: OFFSET, left: OFFSET }}
      mobileOffset={{
        top: BELOW_TOP_CHROME,
        bottom: ABOVE_BOTTOM_NAV,
        left: OFFSET,
        right: OFFSET,
      }}
      containerAriaLabel="Avisos"
      style={TOKENS}
      toastOptions={{
        classNames: {
          toast: 'font-sans shadow-raised!',
          title: 'text-[0.9375rem] font-semibold',
          description: 'text-muted-foreground!',
        },
      }}
    />
  );
}
