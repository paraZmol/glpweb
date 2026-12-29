// PLAN 10.2b-a — one tap on «Descargar mis datos» and the guards of the free quota
// (provisional decisions: once a day per device, the prepared file reused within a visit).
import { describe, expect, it, vi } from 'vitest';
import { OfflineError } from '../../domain/tenancy/errors';
import type { MyDataFile } from './download-my-data';
import {
  ALREADY_TODAY_MESSAGE,
  describeMyDataError,
  type MyDataDownloadDeps,
  type PreparedFile,
  runMyDataDownload,
} from './my-data-download';

const UID = 'seed-cliente';
const MORNING = new Date('2026-12-29T14:00:00Z');
const EVENING = new Date('2026-12-30T03:00:00Z'); // 10 p. m. of the 29th in Peru
const NEXT_DAY = new Date('2026-12-30T14:00:00Z');
const FILE: MyDataFile = {
  fileName: 'hornilla-mis-datos-2026-12-29.json',
  content: '{}\n',
  notices: [],
};

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

function depsWith(change: Partial<MyDataDownloadDeps> = {}) {
  const prepare = vi.fn(async () => FILE);
  const save = vi.fn();
  const deps: MyDataDownloadDeps = {
    storage: memoryStorage(),
    prepare,
    save,
    prepared: new Map<string, PreparedFile>(),
    ...change,
  };
  return { deps, prepare, save };
}

describe('runMyDataDownload', () => {
  it('reads and saves the file on the first tap of the day', async () => {
    const { deps, prepare, save } = depsWith();

    const outcome = await runMyDataDownload(UID, MORNING, deps);

    expect(outcome).toEqual({ status: 'saved', fileName: FILE.fileName, notices: [] });
    expect(prepare).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith(FILE);
  });

  it('saves the same file again in the same visit without reading', async () => {
    const { deps, prepare, save } = depsWith();
    await runMyDataDownload(UID, MORNING, deps);

    const outcome = await runMyDataDownload(UID, EVENING, deps);

    expect(outcome).toMatchObject({ status: 'saved', fileName: FILE.fileName });
    expect(prepare).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('reads nothing after a reload on the same day: it says so', async () => {
    const storage = memoryStorage();
    await runMyDataDownload(UID, MORNING, depsWith({ storage }).deps);
    const reloaded = depsWith({ storage });

    const outcome = await runMyDataDownload(UID, EVENING, reloaded.deps);

    expect(outcome).toEqual({ status: 'alreadyToday', message: ALREADY_TODAY_MESSAGE });
    expect(reloaded.prepare).not.toHaveBeenCalled();
    expect(reloaded.save).not.toHaveBeenCalled();
  });

  it('reads again the next day in Peru', async () => {
    const storage = memoryStorage();
    await runMyDataDownload(UID, MORNING, depsWith({ storage }).deps);
    const nextDay = depsWith({ storage });

    await runMyDataDownload(UID, NEXT_DAY, nextDay.deps);

    expect(nextDay.prepare).toHaveBeenCalledOnce();
  });

  it('keeps the guard per account: another account of the device still reads', async () => {
    const storage = memoryStorage();
    await runMyDataDownload(UID, MORNING, depsWith({ storage }).deps);
    const other = depsWith({ storage });

    await runMyDataDownload('seed-otra', EVENING, other.deps);

    expect(other.prepare).toHaveBeenCalledOnce();
  });

  it('does not count a failed download: the next tap reads again', async () => {
    const failing = depsWith({ prepare: vi.fn(async () => Promise.reject(new OfflineError())) });

    const outcome = await runMyDataDownload(UID, MORNING, failing.deps);
    const retry = depsWith({ storage: failing.deps.storage, prepared: failing.deps.prepared });
    await runMyDataDownload(UID, MORNING, retry.deps);

    expect(outcome).toEqual({
      status: 'failed',
      message: 'No hay conexión. Vuelve a intentar cuando regrese.',
      offline: true,
    });
    expect(retry.prepare).toHaveBeenCalledOnce();
  });

  it('marks a failure that is not about the connection as such', async () => {
    const { deps } = depsWith({ prepare: vi.fn(async () => Promise.reject(new Error('bug'))) });

    const outcome = await runMyDataDownload(UID, MORNING, deps);

    expect(outcome).toEqual({
      status: 'failed',
      message: describeMyDataError(new Error('bug')),
      offline: false,
    });
  });

  it('still downloads with the storage blocked by the browser', async () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const { deps, save } = depsWith({ storage: blocked });

    const outcome = await runMyDataDownload(UID, MORNING, deps);

    expect(outcome.status).toBe('saved');
    expect(save).toHaveBeenCalledOnce();
  });
});
