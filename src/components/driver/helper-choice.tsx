import { useId } from 'react';
import { FieldError } from '@/components/common/text-field';
import type { Helper } from '@/domain/staff/helper';
import { cn } from '@/lib/utils';

type HelperChoiceProps = {
  /** The helpers still working there. */
  helpers: readonly Helper[];
  value: string | null;
  error?: string;
  onChange: (helperId: string | null) => void;
};

const CHIP = cn(
  'press min-h-14 rounded-lg px-4 py-2 text-lg font-bold motion-instant inset-ring-2 inset-ring-foreground/30',
  'aria-checked:bg-foreground aria-checked:text-background aria-checked:inset-ring-foreground',
);

/** Truck only: who goes along, or nobody. The helper is optional (user, 2026-11-22). */
export function HelperChoice({ helpers, value, error, onChange }: HelperChoiceProps) {
  const labelId = useId();
  return (
    <div data-invalid={error ? 'true' : undefined} tabIndex={error ? -1 : undefined}>
      <p id={labelId} className="mb-2 text-lg font-bold">
        ¿Sales con ayudante?
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-3">
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          className={CHIP}
          onClick={() => onChange(null)}
        >
          Sin ayudante
        </button>
        {helpers.map((helper) => (
          <button
            key={helper.id}
            type="button"
            role="radio"
            aria-checked={helper.id === value}
            className={CHIP}
            onClick={() => onChange(helper.id)}
          >
            {helper.name}
          </button>
        ))}
      </div>
      {error && <FieldError id={`${labelId}-error`}>{error}</FieldError>}
    </div>
  );
}
