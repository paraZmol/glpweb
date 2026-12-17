import { useEffect, useState } from 'react';
import { ROLE_LABELS } from '@/components/layout/role-labels';
import type { ReportRange } from '@/domain/reports/range';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { MemberRole } from '@/domain/tenancy/types';
import { rangeLabel } from '@/features/reports/report-copy';
import { formatDateTime } from '@/lib/format-date';

type PrintHeaderProps = {
  distributorName: string;
  range: ReportRange;
  role: MemberRole;
};

/**
 * The head of a printed report (PLAN §11, 2026-12-16): whose figures, which days, when it was
 * printed and by which role. Only on paper; the screen has its own title and range line.
 */
export function PrintHeader({ distributorName, range, role }: PrintHeaderProps) {
  const [printedAt, setPrintedAt] = useState(() => new Date());
  useEffect(() => {
    const stamp = () => setPrintedAt(new Date());
    window.addEventListener('beforeprint', stamp);
    return () => window.removeEventListener('beforeprint', stamp);
  }, []);
  return (
    <header className="hidden border-b pb-3 print:block">
      <p className="text-sm font-semibold text-muted-foreground">Reporte</p>
      <p className="font-heading text-2xl font-extrabold">{distributorName}</p>
      <p className="mt-1 font-heading text-lg font-bold first-letter:uppercase">
        {rangeLabel(range)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground tabular-nums">
        Impreso el {formatDateTime(printedAt, DEFAULT_TIMEZONE)} · {ROLE_LABELS[role]}
      </p>
    </header>
  );
}
