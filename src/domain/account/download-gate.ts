import { EXPORT_ONCE_PER_DAY_PER_DEVICE, EXPORT_REUSES_FILE_IN_SESSION } from './constants';

// Whether a tap on «Descargar mis datos» reads (PLAN 10.2b-a, provisional decisions on the
// quota): days are `AAAA-MM-DD` in Peru. Nothing here reads a clock or the device's storage.

/** `reuse`: save the file prepared earlier in this visit; `alreadyToday`: read nothing. */
export type DownloadGate = 'reuse' | 'alreadyToday' | 'read';

export interface DownloadGateInput {
  today: string;
  /** Day of the last download that finished on this device for this account; null if none. */
  lastDownloadDay: string | null;
  /** Day the file kept in memory was prepared; null if none is kept. */
  preparedDay: string | null;
}

export interface DownloadGatePolicy {
  oncePerDay: boolean;
  reusesFile: boolean;
}

const DEFAULT_POLICY: DownloadGatePolicy = {
  oncePerDay: EXPORT_ONCE_PER_DAY_PER_DEVICE,
  reusesFile: EXPORT_REUSES_FILE_IN_SESSION,
};

/** What a tap does. A file prepared on another day is not saved again: its name has that day. */
export function downloadGate(
  input: DownloadGateInput,
  policy: DownloadGatePolicy = DEFAULT_POLICY,
): DownloadGate {
  if (policy.reusesFile && input.preparedDay === input.today) return 'reuse';
  if (policy.oncePerDay && input.lastDownloadDay === input.today) return 'alreadyToday';
  return 'read';
}
