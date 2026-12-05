import { useId } from 'react';
import { FieldError } from '@/components/common/text-field';

type NoteFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  error?: string;
  hint?: string;
};

/** A short free text with its counter: the note of a cancellation, a reassignment or a rejection. */
export function NoteField({ label, value, onChange, maxLength, error, hint }: NoteFieldProps) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : `${id}-count`]
    .filter(Boolean)
    .join(' ');
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.9375rem] font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <textarea
        id={id}
        rows={3}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="w-full rounded-lg border-[1.5px] border-input bg-card px-3 py-2.5 text-base text-foreground aria-invalid:border-destructive"
      />
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      <p id={`${id}-count`} className="mt-1 text-sm text-muted-foreground tabular-nums">
        {value.trim().length} de {maxLength} caracteres
      </p>
    </div>
  );
}
