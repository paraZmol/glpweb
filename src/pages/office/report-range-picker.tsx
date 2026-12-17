import { useState } from 'react';
import { CHIP_CLASS } from '@/components/catalog/weight-choice';
import type { ReportRange } from '@/domain/reports/range';
import {
  CUSTOM_RANGE_LABEL,
  presetRange,
  RANGE_PRESETS,
  type RangeChoice,
} from '@/features/reports/report-copy';
import { CustomRange } from './report-custom-range';

type ReportRangePickerProps = {
  choice: RangeChoice;
  range: ReportRange;
  onChange: (choice: RangeChoice, range: ReportRange) => void;
};

/**
 * "Hoy", "7 días", "30 días" with one tap, or two dates of up to 31 days (PLAN 8.1). The dates
 * are checked in `report-custom-range` before anything is read.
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
        <CustomRange
          initial={range}
          isShown={choice === 'custom'}
          onPick={(picked) => onChange('custom', picked)}
        />
      )}
    </div>
  );
}
