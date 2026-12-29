import type { CSSProperties } from 'react';
import { useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { ROUTES } from '@/lib/routes';
import { useIsDesktop } from '@/lib/use-media-query';
import { useToastsKeepFocus } from './use-toasts-keep-focus';
import { useToastsOffTheTabKey } from './use-toasts-off-the-tab-key';
import { useToastsReach } from './use-toasts-reach';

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
/** On desktop the page header holds its main action on the right: the toast comes in below it. */
const BELOW_PAGE_HEADER = 'calc(var(--top-inset) + 7rem)';
/**
 * On the driver's phone the top bar (3.5 rem) is covered whole, never half hidden by the toast,
 * and the "Sin conexión" strip above it is left to be read (its measured height, one or two
 * lines). `scroll-padding-top` in `index.css` counts the same.
 */
const OVER_TOP_BAR = 'calc(var(--offline-strip-height, 0px) + 0.5rem)';
/** On the driver's desktop the toast stays over the map, past the 224 px side bar (14 rem). */
const PAST_SIDE_BAR = 'calc(14rem + 2rem)';
/**
 * Toasts in sight at once. The driver sees one, the newest: three stacked at the top covered the
 * amount and its shortcuts with the number pad open (ux-reviewer 2026-12-28).
 */
const SHOWN = 3;
const SHOWN_TO_DRIVER = 1;

/** The driver's screens keep their big buttons at the bottom, under the thumb. */
const isDriverScreen = (pathname: string) =>
  pathname === ROUTES.driverHome || pathname.startsWith(`${ROUTES.driverHome}/`);

/**
 * Container of the toasts (motion-system §5): they rise from the bottom on a phone, above the
 * bottom bar, and come in at the top right on desktop. On the driver's phone they come in at
 * the top: at the bottom they would land where the thumb just pressed (a touch leaves the
 * toast "hovered", so it stays open) and cover the next button. On the driver's desktop they
 * come in at the bottom left, over the map: on the right they covered the payment of the order.
 * Show one with `toast`.
 */
export function AppToaster() {
  const isDesktop = useIsDesktop();
  const isDriver = isDriverScreen(useLocation().pathname);
  const ref = useToastsOffTheTabKey<HTMLElement>();
  useToastsKeepFocus(ref);
  const shown = isDriver ? SHOWN_TO_DRIVER : SHOWN;
  useToastsReach(ref, shown);
  const position = isDesktop
    ? isDriver
      ? 'bottom-left'
      : 'top-right'
    : isDriver
      ? 'top-center'
      : 'bottom-center';
  const top = isDesktop ? BELOW_PAGE_HEADER : isDriver ? OVER_TOP_BAR : BELOW_TOP_CHROME;
  const left = isDesktop && isDriver ? PAST_SIDE_BAR : OFFSET;
  return (
    <Toaster
      ref={ref}
      theme="system"
      position={position}
      visibleToasts={shown}
      offset={{ top, right: OFFSET, bottom: OFFSET, left }}
      mobileOffset={{
        top,
        bottom: ABOVE_BOTTOM_NAV,
        left: OFFSET,
        right: OFFSET,
      }}
      containerAriaLabel="Avisos"
      style={TOKENS}
      toastOptions={{
        closeButtonAriaLabel: 'Cerrar aviso',
        classNames: {
          toast: 'font-sans shadow-raised!',
          title: 'text-[0.9375rem] font-semibold',
          description: 'text-muted-foreground!',
        },
      }}
    />
  );
}
