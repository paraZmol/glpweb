import { Download } from 'lucide-react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Panel } from '@/components/layout/page-header';
import { PanelTitle } from '@/components/reports/operation-panels';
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

/**
 * The owner's two CSV files of the range (PLAN 8.2): orders without the customer's contact, and
 * shifts with their settlement. Read on the tap, saved on this device.
 */
export function ReportDownloads(params: CsvDownloadParams) {
  const { busy, outcome, download } = useCsvDownload(params);
  return (
    <Panel dense>
      <section aria-labelledby="descargar" className="flex flex-col gap-4">
        <div>
          <PanelTitle id="descargar">Descargar para tu hoja de cálculo</PanelTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Los pedidos y las jornadas {params.range.from === params.range.to && 'del '}
            {rangeLabel(params.range)}, uno por fila. El archivo de pedidos no lleva nombre,
            teléfono ni dirección de los clientes. Solo tú puedes descargarlos.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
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
        </div>
        {outcome && <Outcome outcome={outcome} />}
      </section>
    </Panel>
  );
}
