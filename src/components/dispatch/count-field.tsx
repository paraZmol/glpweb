import { useId } from 'react';
import { FieldError } from '@/components/common/text-field';
import { cn } from '@/lib/utils';
import { MismatchTag } from './mismatch-tag';

type CountFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What was expected, said beside the field ("Esperado 2" or "Esperado S/ 134.00"). */
  expected: string;
  mismatch: number | null;
  mismatchLabel: string;
  error?: string;
  disabled?: boolean;
  /** Soles instead of whole cylinders: a decimal keyboard and a wider box. */
  isMoney?: boolean;
  /** A fixed sign inside the box, before what is typed ("S/"). */
  prefix?: string;
};

/** One count of the settlement: the field, what was expected and how they compare. */
export function CountField(props: CountFieldProps) {
  const { label, value, onChange, expected, mismatch, mismatchLabel, error, disabled } = props;
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[0.9375rem] font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="relative">
          {props.prefix && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-heading text-lg font-bold text-muted-foreground"
            >
              {props.prefix}
            </span>
          )}
          <input
            id={id}
            type="text"
            inputMode={props.isMoney ? 'decimal' : 'numeric'}
            autoComplete="off"
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-expected${error ? ` ${id}-error` : ''}`}
            className={cn(
              'h-12 rounded-lg border-[1.5px] border-input bg-card px-3 text-center font-heading text-lg font-bold tabular-nums',
              'text-foreground aria-invalid:border-destructive disabled:opacity-60',
              props.isMoney ? 'w-36' : 'w-20',
              props.prefix && 'pr-4 pl-10 text-right',
            )}
          />
        </span>
        <span id={`${id}-expected`} className="text-sm text-muted-foreground tabular-nums">
          {expected}
        </span>
        <MismatchTag mismatch={mismatch} label={mismatchLabel} />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
