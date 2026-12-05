import { Check, Truck } from 'lucide-react';
import { StateChip } from '@/components/common/state-chip';
import type { DriverOption } from '@/features/shifts/dispatch-drivers';
import { GLYPH_STROKE, ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

type DriverChoiceProps = {
  labelId: string;
  options: readonly DriverOption[];
  chosen: string | null;
  onChoose: (driverUid: string) => void;
};

/** The drivers on an approved shift as cards; the busy ones, or without balones, cannot be picked. */
export function DriverChoice({ labelId, options, chosen, onChoose }: DriverChoiceProps) {
  return (
    <div role="radiogroup" aria-labelledby={labelId} className="flex flex-col gap-2">
      {options.map((option) => {
        const isFree = option.carrying === null && option.covers;
        const isChosen = option.driverUid === chosen;
        return (
          <button
            key={option.driverUid}
            type="button"
            role="radio"
            aria-checked={isChosen}
            disabled={!isFree}
            onClick={() => onChoose(option.driverUid)}
            className={cn(
              'press flex min-h-16 items-center gap-3 rounded-lg p-3 text-left transition-colors motion-fast',
              'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
              'disabled:opacity-60',
              isChosen
                ? 'bg-primary-soft inset-ring-2 inset-ring-primary'
                : 'bg-card inset-ring-[1.5px] inset-ring-border enabled:hover:bg-muted',
            )}
          >
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-muted"
            >
              {isChosen ? (
                <Check className="size-4" strokeWidth={GLYPH_STROKE} />
              ) : (
                <Truck className="size-4" strokeWidth={ICON_STROKE} />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold wrap-anywhere">{option.driverName}</span>
              <span className="block text-sm text-muted-foreground">
                {option.vehicleName} · lleva {option.loadCylinders} balones
              </span>
            </span>
            {isFree ? (
              <StateChip state="free">Libre</StateChip>
            ) : (
              <StateChip state={option.covers ? 'busy' : 'danger'}>
                {option.covers ? 'Con pedido' : 'Sin balones'}
              </StateChip>
            )}
          </button>
        );
      })}
    </div>
  );
}
