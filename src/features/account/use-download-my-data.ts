import { useCallback, useState } from 'react';
import { OfflineError, ServiceBusyError } from '../../domain/tenancy/errors';
import { saveTextFile } from '../../lib/save-text-file';
import { useAsyncAction } from '../../lib/use-async-action';

// "Download my data" in «Tu cuenta» (PLAN 10.2b-a): read on the tap, saved on the device.

export type MyDataOutcome =
  | {
      status: 'saved';
      fileName: string;
      /** Lists cut at their cap (provisional decision on the orders); empty when none. */
      notices: string[];
    }
  | { status: 'failed'; message: string };

const OFFLINE_MESSAGE = 'No hay conexión. Vuelve a intentar cuando regrese.';
const BUSY_MESSAGE = 'Hornilla está con mucha demanda ahora. Vuelve a intentar en un rato.';
const FAILED_MESSAGE = 'No pudimos preparar tus datos. Vuelve a intentar.';

/** Message in Spanish for a download that could not finish. */
export function describeMyDataError(error: unknown): string {
  if (error instanceof OfflineError) return OFFLINE_MESSAGE;
  if (error instanceof ServiceBusyError) return BUSY_MESSAGE;
  return FAILED_MESSAGE;
}

/**
 * `download()` reads everything the account `uid` may read about itself and saves it as
 * `hornilla-mis-datos-AAAA-MM-DD.json`; a second tap while it runs is ignored. `isDownloading`
 * drives the loading state of the button; `outcome` is the last answer (null before the first
 * and while one runs). Pass null while the session is not known: `download()` does nothing.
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
        try {
          // What it reads stays out of the account screen's chunk until a file is asked for.
          const { prepareMyDataFile } = await import('./download-my-data');
          const file = await prepareMyDataFile(uid, new Date());
          saveTextFile(file.fileName, file.content, 'application/json');
          setOutcome({ status: 'saved', fileName: file.fileName, notices: file.notices });
        } catch (error) {
          setOutcome({ status: 'failed', message: describeMyDataError(error) });
        }
      }),
    [run, uid],
  );

  return { download, isDownloading: isRunning, outcome };
}
