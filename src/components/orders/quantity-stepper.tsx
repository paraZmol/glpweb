import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

const STEP_BUTTON =
  'press-stepper grid size-11 shrink-0 place-items-center rounded-full bg-card text-foreground inset-ring-[1.5px] inset-ring-border transition-colors motion-instant hover:bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:opacity-40';

type QuantityStepperProps = {
  /** What is being counted, for the screen reader: "Balón 10 kg Marca Uno, recarga". */
  label: string;
  quantity: number;
  onChange: (quantity: number) => void;
  /** False when the order already holds all the cylinders it may. */
  canAdd: boolean;
  className?: string;
};

/**
 * Add, then − quantity +. Zero shows a single "Agregar": the stepper only appears once there is
 * something to count (design-craft §4, no dropdowns). The number is announced politely.
 */
export function QuantityStepper({
  label,
  quantity,
  onChange,
  canAdd,
  className,
}: QuantityStepperProps) {
  if (quantity === 0) {
    return (
      <Button
        variant="soft"
        size="sm"
        data-focus-key={`${label}:add`}
        disabled={!canAdd}
        onClick={() => onChange(1)}
        className={className}
      >
        <Plus aria-hidden="true" strokeWidth={ICON_STROKE} />
        Agregar<span className="sr-only"> {label}</span>
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} className={cn('flex items-center gap-3', className)}>
      <button
        type="button"
        data-focus-key={`${label}:less`}
        className={STEP_BUTTON}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        <span className="sr-only">Quitar uno</span>
      </button>
      <output
        aria-live="polite"
        className="min-w-8 text-center font-heading text-xl font-extrabold tabular-nums"
      >
        {quantity}
      </output>
      <button
        type="button"
        data-focus-key={`${label}:more`}
        className={STEP_BUTTON}
        disabled={!canAdd}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        <span className="sr-only">Agregar uno</span>
      </button>
    </div>
  );
}
