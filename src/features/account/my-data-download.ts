import { downloadGate } from '../../domain/account/download-gate';
import { reportDayOf } from '../../domain/reports/report-day';
import { OfflineError, ServiceBusyError } from '../../domain/tenancy/errors';
import type { MyDataFile } from './download-my-data';

// One tap on «Descargar mis datos» (PLAN 10.2b-a), with the guards of the free quota
// (provisional decisions): once a day per device and account, and within a visit the file
// already prepared is saved again without reading. Days are in Peru. Two tabs tapped at the same
// time both read: the file kept in memory is per page and the mark is written only once a
// download finished (accepted, role-walker 2026-12-29).

export type MyDataOutcome =
  | {
      status: 'saved';
      fileName: string;
      /** Lists cut at their cap (provisional decision on the orders); empty when none. */
      notices: string[];
    }
  /** The account downloaded today on this device: nothing was read. */
  | { status: 'alreadyToday'; message: string }
  /** `offline`: it failed for lack of connection; the screen drops it once the signal is back. */
  | { status: 'failed'; message: string; offline: boolean };

/** The file kept in memory for this visit, with the day it was prepared. */
export interface PreparedFile extends MyDataFile {
  day: string;
}

export interface MyDataDownloadDeps {
  /** Where the day of the last download is kept; null when the browser blocks storage. */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  prepare: (uid: string, now: Date) => Promise<MyDataFile>;
  save: (file: MyDataFile) => void;
  /** By uid; lives as long as the page. */
  prepared: Map<string, PreparedFile>;
}

/** Holds only the day: the key names the account by its uid, a code. */
const DAY_KEY_PREFIX = 'hornilla.myDataDay.';

const OFFLINE_MESSAGE = 'No hay conexión. Vuelve a intentar cuando regrese.';
const BUSY_MESSAGE = 'Hornilla está con mucha demanda ahora. Vuelve a intentar en un rato.';
const FAILED_MESSAGE =
  'No pudimos preparar tus datos. Vuelve a intentar; si vuelve a fallar, recarga la página.';
export const ALREADY_TODAY_MESSAGE =
  'Ya descargaste tus datos hoy en este dispositivo. Busca en Descargas el archivo que empieza con “hornilla-mis-datos”. Mañana puedes descargar otro.';

/** Message in Spanish for a download that could not finish. */
export function describeMyDataError(error: unknown): string {
  if (error instanceof OfflineError) return OFFLINE_MESSAGE;
  if (error instanceof ServiceBusyError) return BUSY_MESSAGE;
  return FAILED_MESSAGE;
}

function readDay(storage: MyDataDownloadDeps['storage'], uid: string): string | null {
  try {
    return storage?.getItem(DAY_KEY_PREFIX + uid) ?? null;
  } catch {
    return null; // blocked storage: only the guard within the visit remains
  }
}

function writeDay(storage: MyDataDownloadDeps['storage'], uid: string, day: string): void {
  try {
    storage?.setItem(DAY_KEY_PREFIX + uid, day);
  } catch {
    // Full or blocked storage: the file was saved all the same.
  }
}

const savedOutcome = (file: MyDataFile): MyDataOutcome => ({
  status: 'saved',
  fileName: file.fileName,
  notices: file.notices,
});

/** Reads (or not, per the guards) and saves the account's file; never throws. */
export async function runMyDataDownload(
  uid: string,
  now: Date,
  deps: MyDataDownloadDeps,
): Promise<MyDataOutcome> {
  const today = reportDayOf(now);
  const kept = deps.prepared.get(uid);
  const gate = downloadGate({
    today,
    lastDownloadDay: readDay(deps.storage, uid),
    preparedDay: kept?.day ?? null,
  });
  if (gate === 'reuse' && kept) {
    deps.save(kept);
    return savedOutcome(kept);
  }
  if (gate === 'alreadyToday') return { status: 'alreadyToday', message: ALREADY_TODAY_MESSAGE };
  try {
    const file = await deps.prepare(uid, now);
    deps.save(file);
    writeDay(deps.storage, uid, today);
    deps.prepared.set(uid, { ...file, day: today });
    return savedOutcome(file);
  } catch (error) {
    return {
      status: 'failed',
      message: describeMyDataError(error),
      offline: error instanceof OfflineError,
    };
  }
}
