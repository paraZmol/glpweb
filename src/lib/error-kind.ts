import { OfflineError, ServiceBusyError } from '@/domain/tenancy/errors';
import { reloadKeepingFragment } from './address-fragment';
import { activateWaitingWorker } from './pwa/waiting-worker';

/**
 * What a failed screen means to the person (PLAN 4.7): each kind has its own screen.
 * `newVersion` is a part of the app that could not be downloaded while the device is online
 * (a new version replaced it); the same failure without a connection is plain `offline`.
 */
export type ErrorKind = 'busy' | 'offline' | 'newVersion' | 'server';

// What each browser says when a dynamic `import()` cannot fetch its file.
const CHUNK_FAILURE =
  /dynamically imported module|importing a module script failed|ChunkLoadError|Loading chunk \S+ failed|error loading dynamically/i;

/** A part of the app (a lazy chunk) that could not be downloaded. */
export function isChunkLoadError(error: unknown): boolean {
  if (error instanceof Error)
    return error.name === 'ChunkLoadError' || CHUNK_FAILURE.test(error.message);
  return typeof error === 'string' && CHUNK_FAILURE.test(error);
}

/** The service has no room left (free quota spent). */
export function isServiceBusy(error: unknown): boolean {
  return error instanceof ServiceBusyError;
}

export function errorKindOf(error: unknown, isOnline: boolean): ErrorKind {
  if (isServiceBusy(error)) return 'busy';
  if (isChunkLoadError(error)) return isOnline ? 'newVersion' : 'offline';
  if (error instanceof OfflineError && !isOnline) return 'offline';
  return 'server';
}

const UPDATE_MARK = 'hornilla:update-tried';
const UPDATE_WINDOW_MS = 60_000;

/** True when an update was tried a moment ago and the part still failed: do not promise again. */
export function updateAlreadyTried(now = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(UPDATE_MARK));
    return at > 0 && now - at < UPDATE_WINDOW_MS;
  } catch {
    return false;
  }
}

/** Reloads to fetch the new version, leaving a mark so a failing reload is not repeated forever. */
export async function reloadForUpdate(): Promise<void> {
  try {
    sessionStorage.setItem(UPDATE_MARK, String(Date.now()));
  } catch {
    // Without storage there is no mark; the person still decides each time (it is a button).
  }
  // A waiting service worker reloads the page itself once it takes over (PLAN 7.2).
  if (await activateWaitingWorker()) return;
  reloadKeepingFragment();
}
