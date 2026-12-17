import { useState } from 'react';
import type { ReportRange } from '../../domain/reports/range';
import type { MemberRole } from '../../domain/tenancy/types';
import { saveTextFile } from '../../lib/save-text-file';
import type { CsvFile } from './export-csv';
import { describeReportError, truncatedCsvNotice } from './report-messages';

// The two CSV buttons of the owner (PLAN 8.2): read on the tap, saved on the device.

export type CsvKind = 'orders' | 'shifts';

export interface CsvDownloadParams {
  distributorId: string;
  role: MemberRole;
  currency: string;
  range: ReportRange;
  /** By uid, for the driver column of the orders. */
  driverNames: ReadonlyMap<string, string>;
}

export type CsvOutcome =
  | { kind: CsvKind; status: 'saved'; fileName: string; rows: number; notice: string | null }
  | { kind: CsvKind; status: 'failed'; message: string };

/** What a saved file says: its name and rows, and the cap when it was reached. */
export const savedFileNotice = (file: CsvFile) =>
  file.truncated ? truncatedCsvNotice(file.rows) : null;

/**
 * `download(kind)` reads the rows of the range and saves the file; `busy` names the one being
 * read (both buttons wait meanwhile) and `outcome` the last answer. Cost: see `exportOrdersCsv`
 * and `exportShiftsCsv`.
 */
export function useCsvDownload(params: CsvDownloadParams) {
  const [busy, setBusy] = useState<CsvKind | null>(null);
  const [outcome, setOutcome] = useState<CsvOutcome | null>(null);

  const download = async (kind: CsvKind) => {
    if (busy) return;
    setBusy(kind);
    setOutcome(null);
    const request = { ...params, now: new Date() };
    try {
      // The exports and what they read stay out of the screen's chunk until a file is asked for.
      const { exportOrdersCsv, exportShiftsCsv } = await import('./export-csv');
      const file =
        kind === 'orders'
          ? await exportOrdersCsv(request, params.driverNames)
          : await exportShiftsCsv(request);
      saveTextFile(file.fileName, file.content);
      const { fileName, rows } = file;
      setOutcome({ kind, status: 'saved', fileName, rows, notice: savedFileNotice(file) });
    } catch (error) {
      setOutcome({ kind, status: 'failed', message: describeReportError(error) });
    } finally {
      setBusy(null);
    }
  };

  return { busy, outcome, download };
}
