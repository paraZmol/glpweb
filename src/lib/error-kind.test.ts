import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineError, ServiceBusyError } from '../domain/tenancy/errors';
import {
  errorKindOf,
  isChunkLoadError,
  isPartGone,
  reloadForUpdate,
  reloadToRetry,
  updateAlreadyTried,
} from './error-kind';

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x.test/assets/office-1a2b.js',
    'error loading dynamically imported module: https://x.test/assets/a.js',
    'Importing a module script failed.',
    'Loading chunk 42 failed.',
  ])('recognises the browser message "%s"', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it('recognises a ChunkLoadError by name', () => {
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
  });

  it('does not take a plain bug for a missing part', () => {
    expect(isChunkLoadError(new TypeError('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError({ message: 'dynamically imported module' })).toBe(false);
  });
});

describe('errorKindOf', () => {
  const chunk = new TypeError('Failed to fetch dynamically imported module: /a.js');

  it('says "part failed" for a missing part while online, "offline" without a connection', () => {
    expect(errorKindOf(chunk, true)).toBe('partFailed');
    expect(errorKindOf(chunk, false)).toBe('offline');
  });

  it('says "busy" for a spent quota whatever the connection', () => {
    expect(errorKindOf(new ServiceBusyError(), true)).toBe('busy');
  });

  it('says "offline" for a failed read only when the device has no connection', () => {
    expect(errorKindOf(new OfflineError(), false)).toBe('offline');
    expect(errorKindOf(new OfflineError(), true)).toBe('server');
  });

  it('says "server" for anything else', () => {
    expect(errorKindOf(new Error('boom'), true)).toBe('server');
    expect(errorKindOf('boom', false)).toBe('server');
  });
});

describe('isPartGone', () => {
  const failed = new TypeError(
    'Failed to fetch dynamically imported module: https://x.test/assets/office-1a2b.js',
  );
  const answer = (status: number, type: string) => () =>
    Promise.resolve(new Response('', { status, headers: { 'content-type': type } }));

  it('asks for the same file again, past every cache', async () => {
    const fetchPart = vi.fn(answer(200, 'text/javascript'));

    await isPartGone(failed, fetchPart);

    expect(fetchPart).toHaveBeenCalledWith(
      'https://x.test/assets/office-1a2b.js',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it.each([
    ['the page of the app instead of a script (Hosting rewrite)', 200, 'text/html'],
    ['"not found"', 404, 'text/plain'],
  ])('is gone when the server answers %s', async (_, status, type) => {
    expect(await isPartGone(failed, answer(status, type))).toBe(true);
  });

  it('is not gone when the script is still there: the download itself failed', async () => {
    expect(await isPartGone(failed, answer(200, 'application/javascript'))).toBe(false);
  });

  it('is not gone when asking again fails too: nothing is known', async () => {
    expect(await isPartGone(failed, () => Promise.reject(new TypeError('Failed to fetch')))).toBe(
      false,
    );
  });

  it('is not gone when the message does not name the file (Safari)', async () => {
    const fetchPart = vi.fn(answer(404, 'text/plain'));

    expect(await isPartGone(new TypeError('Importing a module script failed.'), fetchPart)).toBe(
      false,
    );
    expect(fetchPart).not.toHaveBeenCalled();
  });
});

describe('the update mark', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubWindow() {
    const store = new Map<string, string>();
    const reload = vi.fn();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    vi.stubGlobal('window', { location: { reload } });
    return reload;
  }

  it('reloads and remembers it, so the next screen knows the reload did not help', async () => {
    const reload = stubWindow();
    expect(updateAlreadyTried()).toBe(false);

    await reloadForUpdate();

    expect(reload).toHaveBeenCalledOnce();
    expect(updateAlreadyTried()).toBe(true);
    expect(updateAlreadyTried(Date.now() + 61_000)).toBe(false);
  });

  it('a plain retry reloads without the mark: a later new version still offers "Actualizar"', async () => {
    const reload = stubWindow();

    await reloadToRetry();

    expect(reload).toHaveBeenCalledOnce();
    expect(updateAlreadyTried()).toBe(false);
  });

  it('still reloads when the storage is not available', async () => {
    const reload = vi.fn();
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    vi.stubGlobal('window', { location: { reload } });

    await reloadForUpdate();

    expect(reload).toHaveBeenCalledOnce();
    expect(updateAlreadyTried()).toBe(false);
  });

  it('lets a waiting service worker take over instead of reloading into the old version', async () => {
    const reload = stubWindow();
    const postMessage = vi.fn();
    const addEventListener = vi.fn();
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistration: () => Promise.resolve({ waiting: { postMessage } }),
        addEventListener,
      },
    });

    await reloadForUpdate();

    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(addEventListener).toHaveBeenCalledWith('controllerchange', expect.any(Function), {
      once: true,
    });
    expect(reload).not.toHaveBeenCalled();
  });
});
