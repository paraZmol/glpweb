import { OfflineError, ServiceBusyError } from '@/domain/tenancy/errors';
import { reloadKeepingFragment } from './address-fragment';
import { activateWaitingWorker } from './pwa/waiting-worker';

/**
 * What a failed screen means to the person (PLAN 4.7): each kind has its own screen.
 * A part of the app that could not be downloaded is `offline` without a connection. Online it is
 * `partFailed`, which says neither cause, until `isPartGone` shows the file is no longer published
 * (a new version replaced it): then `newVersion` (2026-12-23).
 */
export type ErrorKind = 'busy' | 'offline' | 'newVersion' | 'partFailed' | 'server';

// What each browser says when a dynamic `import()` cannot fetch its file.
const CHUNK_FAILURE =
  /dynamically imported module|importing a module script failed|ChunkLoadError|Loading chunk \S+ failed|error loading dynamically/i;

/** A part of the app (a lazy chunk) that could not be downloaded. */
export function isChunkLoadError(error: unknown): boolean {
  if (error instanceof Error)
    return error.name === 'ChunkLoadError' || CHUNK_FAILURE.test(error.message);
  return typeof error === 'string' && CHUNK_FAILURE.test(error);
}

// The address of the file in the browser's message (Chrome and Firefox name it; Safari does not).
const PART_URL = /(?:https?:\/\/|\/)[^\s'"]+\.js\b/;
const PART_CHECK_TIMEOUT_MS = 4_000;

type FetchPart = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Whether the part that failed is no longer published: asked again past every cache, the server
 * answers that it does not exist, or answers the app's page instead of a script (what Hosting
 * serves for a file a deploy removed). A download that fails again, or a message without the
 * address, proves nothing: false.
 */
export async function isPartGone(error: unknown, fetchPart: FetchPart = fetch): Promise<boolean> {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const url = PART_URL.exec(message)?.[0];
  if (!url) return false;
  try {
    const response = await fetchPart(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PART_CHECK_TIMEOUT_MS),
    });
    return !response.ok || !/javascript/i.test(response.headers.get('content-type') ?? '');
  } catch {
    return false;
  }
}

/** The service has no room left (free quota spent). */
export function isServiceBusy(error: unknown): boolean {
  return error instanceof ServiceBusyError;
}

export function errorKindOf(error: unknown, isOnline: boolean): ErrorKind {
  if (isServiceBusy(error)) return 'busy';
  if (isChunkLoadError(error)) return isOnline ? 'partFailed' : 'offline';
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

/**
 * Reloads the page, letting a new version that is waiting take over first: a waiting service
 * worker reloads the page itself once it does (PLAN 7.2). Leaves no mark: what "Reintentar" does
 * when a part did not arrive, which may as well be the signal (2026-12-23).
 */
export async function reloadToRetry(): Promise<void> {
  if (await activateWaitingWorker()) return;
  reloadKeepingFragment();
}

/**
 * What "Actualizar" does: reloads to fetch the new version, leaving a mark so a reload that does
 * not bring it is not promised again (`updateAlreadyTried`).
 */
export async function reloadForUpdate(): Promise<void> {
  try {
    sessionStorage.setItem(UPDATE_MARK, String(Date.now()));
  } catch {
    // Without storage there is no mark; the person still decides each time (it is a button).
  }
  await reloadToRetry();
}
