import { type FormEvent, useState } from 'react';
import { CHIP_CLASS } from '@/components/catalog/weight-choice';
import { Button } from '@/components/common/button';
import { TextField } from '@/components/common/text-field';
import { MAX_REPORT_RANGE_DAYS } from '@/domain/reports/constants';
import { ReportRangeError } from '@/domain/reports/errors';
import { type ReportRange, reportRangeIssue } from '@/domain/reports/range';
import { reportDayOf } from '@/domain/reports/report-day';
import {
  CUSTOM_RANGE_LABEL,
  presetRange,
  RANGE_PRESETS,
  type RangeChoice,
} from '@/features/reports/report-copy';
import { describeReportError } from '@/features/reports/report-messages';

type ReportRangePickerProps = {
  choice: RangeChoice;
  range: ReportRange;
  onChange: (choice: RangeChoice, range: ReportRange) => void;
};

/**
 * "Hoy", "7 días", "30 días" with one tap, or two dates of up to 31 days (PLAN 8.1). The dates
 * are checked here with the domain's rule before anything is read.
 */
export function ReportRangePicker({ choice, range, onChange }: ReportRangePickerProps) {
  const [isCustomOpen, setCustomOpen] = useState(choice === 'custom');
  const chip = (id: RangeChoice, label: string, onPick: () => void) => (
    <button
      key={id}
      type="button"
      role="radio"
      aria-checked={isCustomOpen ? id === 'custom' : choice === id}
      onClick={onPick}
      className={`${CHIP_CLASS} shrink-0 whitespace-nowrap`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Días del reporte" className="flex flex-wrap gap-2">
        {RANGE_PRESETS.map((preset) =>
          chip(preset.id, preset.label, () => {
            setCustomOpen(false);
            onChange(preset.id, presetRange(preset.id, new Date()));
          }),
        )}
        {chip('custom', CUSTOM_RANGE_LABEL, () => setCustomOpen(true))}
      </div>
      {isCustomOpen && (
        <CustomRange initial={range} onPick={(picked) => onChange('custom', picked)} />
      )}
    </div>
  );
}

function CustomRange({
  initial,
  onPick,
}: {
  initial: ReportRange;
  onPick: (range: ReportRange) => void;
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => reportDayOf(new Date()));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const issue = reportRangeIssue({ from, to }, new Date());
    setError(issue ? describeReportError(new ReportRangeError(issue)) : null);
    if (!issue) onPick({ from, to });
  };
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
        onChange={(event) => setFrom(event.target.value)}
        className="min-w-0 sm:w-48"
      />
      <TextField
        label="Hasta"
        type="date"
        name="to"
        max={today}
        value={to}
        error={error ?? undefined}
        hint={error ? undefined : `Hasta ${MAX_REPORT_RANGE_DAYS} días.`}
        onChange={(event) => setTo(event.target.value)}
        className="min-w-0 sm:w-48"
      />
      <Button variant="ink" type="submit" className="col-span-2 sm:mt-7">
        Ver estas fechas
      </Button>
    </form>
  );
}
