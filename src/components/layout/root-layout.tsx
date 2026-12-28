import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { type ComponentType, lazy, Suspense, useEffect } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { OfflineBanner } from '@/components/common/offline-banner';
import { StorageNotice } from '@/components/common/storage-notice';
import { NavigationProgress } from '@/components/motion/navigation-progress';
import { useCurrentPageTitle } from '@/lib/page-title';

const REDIRECT_TOAST_ID = 'google-redirect';

// The service worker and the "new version" notice (PLAN 7.2) come in their own chunk, after the
// first paint: the first screen never waits for them.
const PwaManager = lazy(() =>
  import('@/components/pwa/pwa-manager').then((module) => ({ default: module.PwaManager })),
);
// The toasts (Sonner) too: no screen opens with one. The chunk is asked for on the first render,
// long before a person can do anything that raises a toast. If it can not be fetched the app
// goes on without toasts instead of failing whole.
const AppToaster = lazy<ComponentType>(() =>
  import('@/components/common/app-toaster').then(
    (module) => ({ default: module.AppToaster }),
    () => ({ default: () => null }),
  ),
);
let hasFinishedGoogleRedirect = false;

/**
 * Completes a Google sign-in that left for a full-page redirect (PLAN 2.1). Once per load, and
 * after the first paint: Firebase is fetched apart so it never delays the landing page.
 */
function useFinishGoogleRedirectOnce() {
  useEffect(() => {
    if (hasFinishedGoogleRedirect) return;
    hasFinishedGoogleRedirect = true;
    void (async () => {
      const [actions, messages] = await Promise.all([
        import('@/features/auth/auth-actions'),
        import('@/features/auth/auth-messages'),
      ]);
      try {
        await actions.finishGoogleRedirect();
      } catch (error) {
        const { toast } = await import('sonner');
        toast.error(messages.describeAuthError(error), { id: REDIRECT_TOAST_ID });
      }
    })();
  }, []);
}

/** Says the name of the new screen to screen readers after each navigation. */
function RouteAnnouncer() {
  const title = useCurrentPageTitle();
  return (
    <p aria-live="polite" aria-atomic="true" className="sr-only">
      {title}
    </p>
  );
}

/**
 * The one frame around every screen: motion settings, skip link, offline banner, navigation
 * bar, the storage notice and the new version notice (strips in the flow, above the frame of
 * the area), toasts and scroll position kept when going back.
 */
export function RootLayout() {
  useFinishGoogleRedirectOnce();
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        {/* Once focused it is drawn over the toasts too, which sonner puts on a very high layer. */}
        <a
          href="#contenido"
          className="sr-only z-50 focus:z-[calc(infinity)] rounded-full bg-foreground px-4 py-2 font-semibold text-background focus:not-sr-only focus:fixed focus:top-[calc(var(--top-inset)+0.75rem)] focus:left-3"
        >
          Saltar al contenido
        </a>
        <div className="flex min-h-dvh flex-col">
          <OfflineBanner />
          <NavigationProgress />
          <StorageNotice />
          <Suspense fallback={null}>
            <PwaManager />
          </Suspense>
          <Outlet />
        </div>
        <RouteAnnouncer />
        <Suspense fallback={null}>
          <AppToaster />
        </Suspense>
        <ScrollRestoration />
      </MotionConfig>
    </LazyMotion>
  );
}
