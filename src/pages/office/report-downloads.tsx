import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Panel } from '@/components/layout/page-header';
import { PanelTitle } from '@/components/reports/operation-panels';
import type { ReportRange } from '@/domain/reports/range';
import { countLabel, rangeLabel } from '@/features/reports/report-copy';
import {
  type CsvDownloadParams,
  type CsvKind,
  type CsvOutcome,
  useCsvDownload,
} from '@/features/reports/use-csv-download';
import { ICON_STROKE } from '@/lib/icons';

const LABELS: Record<CsvKind, { idle: string; busy: string }> = {
  orders: { idle: 'Descargar pedidos (CSV)', busy: 'Preparando los pedidos…' },
  shifts: { idle: 'Descargar jornadas (CSV)', busy: 'Preparando las jornadas…' },
};

export const PRINT_LABEL = 'Imprimir o guardar en PDF';

function Outcome({ outcome }: { outcome: CsvOutcome }) {
  if (outcome.status === 'failed') {
    return <InlineAlert tone="error">{outcome.message}</InlineAlert>;
  }
  return (
    <InlineAlert tone="success">
      Descargaste {outcome.fileName} ({countLabel(outcome.rows, 'fila', 'filas')}).
      {outcome.notice && <span className="mt-1 block">{outcome.notice}</span>}
    </InlineAlert>
  );
}

/** The owner's two CSV files (PLAN 8.2): read on the tap, saved on this device. */
function CsvButtons(params: CsvDownloadParams) {
  const { busy, outcome, download } = useCsvDownload(params);
  return (
    <>
      {(['orders', 'shifts'] as const).map((kind) => (
        <Button
          key={kind}
          variant="line"
          loading={busy === kind}
          loadingLabel={LABELS[kind].busy}
          disabled={busy !== null && busy !== kind}
          onClick={() => void download(kind)}
        >
          <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
          {LABELS[kind].idle}
        </Button>
      ))}
      {outcome && (
        <div className="basis-full">
          <Outcome outcome={outcome} />
        </div>
      )}
    </>
  );
}

const ofRange = (range: ReportRange) =>
  `${range.from === range.to ? 'del ' : ''}${rangeLabel(range)}`;

type ReportExportProps = {
  range: ReportRange;
  /** The owner's CSV files; null for the dispatcher, who prints its view without money. */
  csv: CsvDownloadParams | null;
};

/**
 * Take the report away (PLAN 8.1–8.2, §11 2026-12-16): print it or save it as PDF with the
 * browser's own print (nothing generated here, nothing sent anywhere), and, for the owner, the
 * orders and shifts as CSV. Never printed itself.
 */
export function ReportExport({ range, csv }: ReportExportProps) {
  return (
    <Panel dense className="print:hidden">
      <section aria-labelledby="llevar" className="flex flex-col gap-4">
        <div>
          <PanelTitle id="llevar">{csv ? 'Imprimir o descargar' : 'Imprimir'}</PanelTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            El reporte {ofRange(range)} tal como lo ves, en papel o en PDF desde la ventana de
            impresión.
            {csv &&
              ' Los archivos CSV llevan los pedidos y las jornadas uno por fila, sin nombre, teléfono ni dirección de los clientes. Solo tú puedes descargarlos.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="line" onClick={() => window.print()}>
            <Printer aria-hidden="true" strokeWidth={ICON_STROKE} />
            {PRINT_LABEL}
          </Button>
          {csv && <CsvButtons {...csv} />}
        </div>
      </section>
    </Panel>
  );
}
