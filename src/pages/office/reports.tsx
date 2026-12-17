import { useMemo, useState } from 'react';
import { ErrorState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/page-header';
import { RefreshLine } from '@/components/orders/refresh-line';
import type { ReportRange } from '@/domain/reports/range';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { OfflineError } from '@/domain/tenancy/errors';
import { useAccount } from '@/features/account/account-context';
import { presetRange, rangeLabel, type RangeChoice } from '@/features/reports/report-copy';
import { describeReportError } from '@/features/reports/report-messages';
import { useReport } from '@/features/reports/use-report';
import { useStaff } from '@/features/staff/use-staff';
import { formatTime } from '@/lib/format-date';
import { usePageTitle } from '@/lib/page-title';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';
import { PrintHeader } from '@/components/reports/print-header';
import { ReportBody, ReportSkeleton } from './report-body';
import { ReportRangePicker } from './report-range-picker';

const LEADS = {
  owner: 'Ventas, pedidos y tiempos de entrega de los días que elijas.',
  dispatcher: 'Pedidos, tiempos de entrega y reparto de los días que elijas.',
} as const;

/** Fixed and neutral, on screen only: why the money is not here. */
const DISPATCHER_SCOPE =
  'Aquí ves pedidos, tiempos y entregas. Los montos y la caja los ve solo el titular.';

/**
 * `/central/reportes` (PLAN 8.1–8.2): the figures of a day or a range of up to 31 days. Read
 * when the range is chosen and on "Actualizar", never live. The owner sees the money and
 * downloads the CSV files; the dispatcher sees the operation only. A driver never gets here:
 * the office guard answers it with "Esta parte no es para tu cuenta.".
 */
export function ReportsPage() {
  usePageTitle('Reportes');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const [choice, setChoice] = useState<RangeChoice>('today');
  const [range, setRange] = useState<ReportRange>(() => presetRange('today', new Date()));
  const ready = current.status === 'ready' ? current : null;
  const distributorId = ready?.distributor.id ?? null;
  const role = ready?.membership.role ?? null;
  const currency = ready?.distributor.currency ?? 'PEN';
  const report = useReport(
    distributorId && role ? { distributorId, role, uid: session.uid, currency, range } : null,
  );
  const seen = useLastSeen(report, `${distributorId}:${role}:${range.from}:${range.to}`);
  // The last report of any range stays, dimmed, while the one of a new range is read.
  const lastShown = useLastSeen(report, `${distributorId}:${role}`);
  const staff = useStaff(distributorId);
  const staffList = useLastSeen(staff, distributorId).data;
  const driverNames = useMemo(
    () => new Map((staffList ?? []).map((member) => [member.uid, member.displayName])),
    [staffList],
  );
  const isOwner = role === 'owner';
  if (!ready || !distributorId) return <ReportSkeleton isOwner={isOwner} />;

  const isOffline =
    !isOnline || (report.status === 'error' && report.error instanceof OfflineError);
  const isLoading = report.status === 'loading';
  const shown = seen.data ?? (isLoading ? lastShown.data : undefined);
  const isUpdating = isLoading && shown !== undefined;
  const failure =
    report.status === 'error' && seen.seenAt
      ? `No pudimos actualizar: mostrando el reporte de las ${formatTime(seen.seenAt, DEFAULT_TIMEZONE)}.`
      : null;
  return (
    <div data-print-sheet="" className="flex flex-col gap-6">
      <PrintHeader
        distributorName={ready.distributor.name}
        range={shown?.range ?? range}
        role={ready.membership.role}
      />
      <div className="print:hidden">
        <PageHeader dense title="Reportes." lead={isOwner ? LEADS.owner : LEADS.dispatcher} />
        {!isOwner && <p className="mt-2 text-sm text-muted-foreground">{DISPATCHER_SCOPE}</p>}
      </div>
      <div className="flex flex-col gap-3 print:hidden">
        <ReportRangePicker
          choice={choice}
          range={range}
          onChange={(nextChoice, nextRange) => {
            setChoice(nextChoice);
            setRange(nextRange);
          }}
        />
        <div className="flex flex-col items-start gap-y-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
          <p className="font-heading text-lg font-bold first-letter:uppercase tabular-nums">
            {choice === 'today' ? `Hoy, ${rangeLabel(range)}` : rangeLabel(range)}
          </p>
          <RefreshLine
            seenAt={seen.seenAt}
            isOffline={isOffline}
            failure={failure}
            onReload={report.reload}
            seenLabel="Leído"
            isBusy={isUpdating}
            offlineHint="Toca Actualizar cuando tengas señal."
          />
        </div>
      </div>
      {report.status === 'error' && shown === undefined ? (
        <ErrorState
          title={isOffline ? 'Sin conexión.' : 'No pudimos cargar el reporte.'}
          description={
            isOffline
              ? 'Para ver el reporte necesitas internet. Vuelve a intentar cuando regrese la señal.'
              : describeReportError(report.error)
          }
          onRetry={report.reload}
          error={report.error}
          className="rounded-lg"
        />
      ) : shown === undefined ? (
        <ReportSkeleton isOwner={isOwner} />
      ) : (
        <div
          aria-busy={isUpdating || undefined}
          // The old report, dimmed while the new one is read, is not one to act on.
          inert={isUpdating || undefined}
          className={cn('transition-opacity motion-base', isUpdating && 'opacity-60')}
        >
          {/* A report of other days is another report: it replaces the old one instead of
              pushing its figures around (no layout shift when a notice comes or goes). */}
          <ReportBody
            key={`${shown.range.from}:${shown.range.to}`}
            report={shown}
            driverNames={driverNames}
            isToday={choice === 'today'}
            downloads={
              isOwner
                ? { distributorId, role: 'owner', currency, range: shown.range, driverNames }
                : null
            }
          />
        </div>
      )}
    </div>
  );
}
