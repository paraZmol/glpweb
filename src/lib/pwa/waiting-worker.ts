import { reloadKeepingFragment } from '../address-fragment';

/**
 * If a new version of the service worker is waiting, lets it take over and reloads once it
 * does. Resolves false when there is none (the caller reloads by itself). Used by the "Versión
 * nueva" screen: a plain reload would keep the old worker and show the same screen again.
 */
export async function activateWaitingWorker(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const waiting = registration?.waiting;
  if (!waiting) return false;
  navigator.serviceWorker.addEventListener('controllerchange', () => reloadKeepingFragment(), {
    once: true,
  });
  // The message every Workbox worker built with `registerType: 'prompt'` listens to.
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return true;
}
