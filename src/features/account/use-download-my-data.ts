import { useCallback, useState } from 'react';
import { saveTextFile } from '../../lib/save-text-file';
import { useAsyncAction } from '../../lib/use-async-action';
import {
  type MyDataDownloadDeps,
  type MyDataOutcome,
  type PreparedFile,
  runMyDataDownload,
} from './my-data-download';

export { describeMyDataError, type MyDataOutcome } from './my-data-download';

// "Download my data" in «Tu cuenta» (PLAN 10.2b-a): read on the tap, saved on the device.

/** The files prepared in this page, by uid: a second tap saves the same one (no reads). */
const preparedFiles = new Map<string, PreparedFile>();

function deviceStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // blocked by the browser (private mode, disabled storage)
  }
}

const browserDeps = (): MyDataDownloadDeps => ({
  storage: deviceStorage(),
  // What it reads stays out of the account screen's chunk until a file is asked for.
  prepare: async (uid, now) => (await import('./download-my-data')).prepareMyDataFile(uid, now),
  save: (file) => saveTextFile(file.fileName, file.content, 'application/json'),
  prepared: preparedFiles,
});

/**
 * `download()` saves `hornilla-mis-datos-AAAA-MM-DD.json` with everything the account `uid` may
 * read about itself; a second tap while it runs is ignored. Guards of the free quota
 * (provisional): the file already prepared in this visit is saved again without reading, and an
 * account that downloaded today on this device gets `alreadyToday` and nothing is read.
 * `isDownloading` drives the loading state of the button; `outcome` is the last answer (null
 * before the first and while one runs). With uid null `download()` does nothing.
 * Cost: see `prepareMyDataFile`.
 */
export function useDownloadMyData(uid: string | null) {
  const { isRunning, run } = useAsyncAction();
  const [outcome, setOutcome] = useState<MyDataOutcome | null>(null);

  const download = useCallback(
    () =>
      run(async () => {
        if (uid === null) return;
        setOutcome(null);
        setOutcome(await runMyDataDownload(uid, new Date(), browserDeps()));
      }),
    [run, uid],
  );

  return { download, isDownloading: isRunning, outcome };
}
