import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineError, ServiceBusyError } from '../domain/tenancy/errors';
import { errorKindOf, isChunkLoadError, reloadForUpdate, updateAlreadyTried } from './error-kind';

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

  it('says "new version" for a missing part while online, "offline" without a connection', () => {
    expect(errorKindOf(chunk, true)).toBe('newVersion');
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
