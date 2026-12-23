// The service worker of the app (PLAN 7.2): it keeps the code of the app on the device so it
// opens without a connection, and tells when a new version is waiting. It never stores data of
// a person: only build files (vite.config.ts, `workbox`). Loaded after the first paint, and
// registered by hand: the few lines below weigh less than `workbox-window`.
import { reloadKeepingFragment } from '../address-fragment';
import { createUpdateChecks, UPDATE_CHECK_MS } from './update-checks';
import { activateWaitingWorker } from './waiting-worker';

/** The worker `vite-plugin-pwa` writes at the root of the build. */
const WORKER_URL = '/sw.js';

let hasNewVersion = false;
let hasStarted = false;
const listeners = new Set<() => void>();

export function subscribeNewVersion(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const isNewVersionWaiting = (): boolean => hasNewVersion;

/**
 * A worker waiting while another one controls the page is a new version. The first install
 * (nobody controlled the page yet) is not: it just takes the page over.
 */
function announceIfWaiting(registration: ServiceWorkerRegistration) {
  if (!registration.waiting || !navigator.serviceWorker.controller || hasNewVersion) return;
  hasNewVersion = true;
  listeners.forEach((listener) => listener());
}

function watchUpdates(registration: ServiceWorkerRegistration) {
  announceIfWaiting(registration);
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') announceIfWaiting(registration);
    });
  });
  const checks = createUpdateChecks({
    update: () => registration.update(),
    isOnline: () => navigator.onLine,
    isVisible: () => document.visibilityState === 'visible',
    now: Date.now,
  });
  window.setInterval(checks.onTick, UPDATE_CHECK_MS);
  document.addEventListener('visibilitychange', checks.onVisibilityChange);
}

async function register() {
  try {
    watchUpdates(await navigator.serviceWorker.register(WORKER_URL, { scope: '/' }));
  } catch {
    // Private mode, blocked by the browser or by a test: the app works the same, online.
  }
}

/** Registers the worker once, after the page has loaded. Without support it does nothing. */
export function startServiceWorker(): void {
  if (hasStarted || !('serviceWorker' in navigator)) return;
  hasStarted = true;
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', () => void register(), { once: true });
}

/**
 * Activates the waiting version; the page reloads itself once it takes over. If another tab
 * already activated it, nothing is waiting any more: a plain reload brings the new version.
 */
export async function updateToNewVersion(): Promise<void> {
  if (!(await activateWaitingWorker())) reloadKeepingFragment();
}
