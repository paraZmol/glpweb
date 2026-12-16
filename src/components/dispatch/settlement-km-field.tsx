import { Pencil } from 'lucide-react';
import { useId } from 'react';
import { StateChip } from '@/components/common/state-chip';
import { FieldError } from '@/components/common/text-field';
import { MAX_ODOMETER_KM } from '@/domain/shifts/constants';
import { formatKm } from '@/features/shifts/shift-messages';

type KmFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What the driver wrote, said beside the field. */
  declaredKm: number | null;
  isChanged: boolean;
  error?: string | undefined;
  disabled: boolean;
};

/** One odometer of the settlement: the field, what was declared and whether it was corrected. */
export function KmField(props: KmFieldProps) {
  const { label, value, declaredKm, isChanged, error, disabled } = props;
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[0.9375rem] font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={String(MAX_ODOMETER_KM).length + 2}
          value={value}
          disabled={disabled}
          onChange={(event) => props.onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-declared${error ? ` ${id}-error` : ''}`}
          className="h-12 w-36 rounded-lg border-[1.5px] border-input bg-card px-3 text-center font-heading text-lg font-bold text-foreground tabular-nums aria-invalid:border-destructive disabled:opacity-60"
        />
        <span id={`${id}-declared`} className="text-sm text-muted-foreground tabular-nums">
          {isChanged && !error && declaredKm !== null ? (
            <StateChip state="paused" icon={Pencil}>
              Corregido: antes {formatKm(declaredKm)}
            </StateChip>
          ) : declaredKm === null ? (
            'Sin dato de quien repartió'
          ) : (
            `Declaró ${formatKm(declaredKm)}`
          )}
        </span>
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
