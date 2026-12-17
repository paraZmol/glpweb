import { type FormEvent, useState } from 'react';
import { Button } from '@/components/common/button';
import { TextField } from '@/components/common/text-field';
import { ReportRangeError } from '@/domain/reports/errors';
import { type ReportRange, type ReportRangeIssue, reportRangeIssue } from '@/domain/reports/range';
import { isReportDay, reportDayOf } from '@/domain/reports/report-day';
import { describeReportError, RANGE_HINT } from '@/features/reports/report-messages';

/** Which date the message of an issue belongs to: a reversed range is about "Desde". */
function fieldOf(issue: ReportRangeIssue, from: string): 'from' | 'to' {
  if (issue === 'reversed') return 'from';
  return issue === 'invalidDay' && !isReportDay(from) ? 'from' : 'to';
}

type CustomRangeProps = {
  initial: ReportRange;
  /** Whether the report below is already of the chosen dates (not of a preset). */
  isShown: boolean;
  onPick: (range: ReportRange) => void;
};

/**
 * Two dates of up to 31 days (PLAN 8.1), checked with the domain's rule before anything is read;
 * the message sits on the field to fix.
 */
export function CustomRange({ initial, isShown, onPick }: CustomRangeProps) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [issue, setIssue] = useState<ReportRangeIssue | null>(null);
  const [today] = useState(() => reportDayOf(new Date()));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = reportRangeIssue({ from, to }, new Date());
    setIssue(found);
    if (!found) onPick({ from, to });
  };
  const message = issue ? describeReportError(new ReportRangeError(issue)) : undefined;
  const errorAt = issue ? fieldOf(issue, from) : null;
  const isBehind = !isShown || from !== initial.from || to !== initial.to;
  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label="Otras fechas"
      className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:items-start"
    >
      <TextField
        label="Desde"
        type="date"
        name="from"
        max={today}
        value={from}
        error={errorAt === 'from' ? message : undefined}
        onChange={(event) => setFrom(event.target.value)}
        className="min-w-0 sm:w-48"
      />
      <TextField
        label="Hasta"
        type="date"
        name="to"
        max={today}
        value={to}
        error={errorAt === 'to' ? message : undefined}
        hint={errorAt === 'to' ? undefined : RANGE_HINT}
        onChange={(event) => setTo(event.target.value)}
        className="min-w-0 sm:w-48"
      />
      <Button type="submit" className="col-span-2 sm:mt-7">
        {isBehind ? 'Ver el reporte de estas fechas' : 'Ver estas fechas'}
      </Button>
    </form>
  );
}
