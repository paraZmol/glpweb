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
import { PrintHeader } from '@/components/reports/print-header';
import { ReportBody, ReportSkeleton } from './report-body';
import { ReportRangePicker } from './report-range-picker';

const LEADS = {
  owner: 'Ventas, pedidos y tiempos de entrega de los días que elijas.',
  dispatcher: 'Pedidos, tiempos de entrega y repartidores de los días que elijas.',
} as const;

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
  const failure =
    report.status === 'error' && seen.seenAt
      ? `No pudimos actualizar: mostrando el reporte de las ${formatTime(seen.seenAt, DEFAULT_TIMEZONE)}.`
      : null;
  return (
    <div data-print-sheet="" className="flex flex-col gap-6">
      <PrintHeader
        distributorName={ready.distributor.name}
        range={range}
        role={ready.membership.role}
      />
      <div className="print:hidden">
        <PageHeader dense title="Reportes." lead={isOwner ? LEADS.owner : LEADS.dispatcher} />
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
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p className="font-heading text-lg font-bold first-letter:uppercase tabular-nums">
            {choice === 'today' ? `Hoy, ${rangeLabel(range)}` : rangeLabel(range)}
          </p>
          <RefreshLine
            seenAt={seen.seenAt}
            isOffline={isOffline}
            failure={failure}
            onReload={report.reload}
            seenLabel="Leído"
          />
        </div>
      </div>
      {report.status === 'error' && seen.data === undefined ? (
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
      ) : seen.data === undefined ? (
        <ReportSkeleton isOwner={isOwner} />
      ) : (
        <ReportBody
          report={seen.data}
          driverNames={driverNames}
          isToday={choice === 'today'}
          range={range}
          downloads={
            isOwner ? { distributorId, role: 'owner', currency, range, driverNames } : null
          }
        />
      )}
    </div>
  );
}
