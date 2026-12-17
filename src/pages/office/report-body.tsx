import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { InlineAlert } from '@/components/common/inline-alert';
import { EmptyState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import { DriversPanel } from '@/components/reports/drivers-panel';
import { CancellationsPanel, OrdersPanel } from '@/components/reports/operation-panels';
import { ReportFigures } from '@/components/reports/report-figures';
import { PaymentsPanel, ProductsPanel } from '@/components/reports/sales-panels';
import { driverRowsOf } from '@/features/reports/driver-rows';
import type { ReportRange } from '@/domain/reports/range';
import type { Report } from '@/features/reports/load-report';
import { OPEN_DAYS_NOTICE, truncatedDaysNotice } from '@/features/reports/report-messages';
import type { CsvDownloadParams } from '@/features/reports/use-csv-download';
import { cn } from '@/lib/utils';
import { ReportExport } from './report-downloads';

const FIGURE_TILES = 4;

export function ReportSkeleton({ isOwner }: { isOwner: boolean }) {
  return (
    <LoadingRegion label="Cargando el reporte" className="flex flex-col gap-6">
      <div
        className={cn(
          'grid grid-cols-2 gap-3 lg:gap-4',
          isOwner ? 'lg:grid-cols-5' : 'lg:grid-cols-4',
        )}
      >
        {Array.from({ length: FIGURE_TILES + (isOwner ? 1 : 0) }, (_, index) => (
          <Bone
            key={index}
            className={cn('h-28 rounded-lg', isOwner && index === 0 && 'col-span-2 lg:col-span-1')}
          />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Bone className="h-72 rounded-lg" />
        <Bone className="h-72 rounded-lg" />
      </div>
    </LoadingRegion>
  );
}

type ReportBodyProps = {
  report: Report;
  driverNames: ReadonlyMap<string, string>;
  /** Present for the owner only: the CSV buttons. */
  downloads: CsvDownloadParams | null;
  /** The days of the report: what the print and the files cover. */
  range: ReportRange;
  isToday: boolean;
};

/**
 * The report of a range (PLAN 8.1): headline figures, the owner's money, the drivers, then the
 * orders by status, origin and cancellation reason. Nothing of money reaches a dispatcher: its
 * report has no sales at all (`loadReport`), so there is nothing here to hide.
 */
export function ReportBody({ report, driverNames, downloads, range, isToday }: ReportBodyProps) {
  const { operation, sales } = report;
  const downloadPanel = <ReportExport range={range} csv={downloads} />;
  if (operation.orders === 0) {
    return (
      <div className="flex flex-col gap-6">
        <Panel dense>
          <EmptyState
            title={isToday ? 'Todavía no hay pedidos hoy.' : 'No hubo pedidos en estos días.'}
            description="Cuando entren pedidos, aquí verás cuántos fueron, cuánto tardaron en llegar y quién los repartió. Prueba también con más días."
          />
        </Panel>
        {downloadPanel}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {(report.openDays.length > 0 || report.truncatedDays.length > 0) && (
        <div className="flex flex-col gap-2">
          {report.openDays.length > 0 && <InlineAlert tone="info">{OPEN_DAYS_NOTICE}</InlineAlert>}
          {report.truncatedDays.length > 0 && (
            <InlineAlert tone="info">
              {truncatedDaysNotice(report.truncatedDays.length)}
            </InlineAlert>
          )}
        </div>
      )}
      <ReportFigures operation={operation} sales={sales} />
      {sales && (
        <div className="grid items-start gap-6 lg:grid-cols-2 print:grid-cols-2">
          <PaymentsPanel sales={sales} />
          <ProductsPanel sales={sales} />
        </div>
      )}
      <DriversPanel
        rows={driverRowsOf(report, driverNames)}
        currency={sales ? sales.currency : null}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2 print:grid-cols-2">
        <OrdersPanel operation={operation} />
        <CancellationsPanel operation={operation} />
      </div>
      {downloadPanel}
    </div>
  );
}
