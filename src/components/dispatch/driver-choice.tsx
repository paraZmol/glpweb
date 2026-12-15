import { Check, Truck } from 'lucide-react';
import { StateChip } from '@/components/common/state-chip';
import {
  type DriverOption,
  isAvailable,
  unavailableReason,
} from '@/features/shifts/dispatch-drivers';
import { GLYPH_STROKE, ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

type DriverChoiceProps = {
  labelId: string;
  options: readonly DriverOption[];
  chosen: string | null;
  onChoose: (driverUid: string) => void;
};

type CardProps = {
  option: DriverOption;
  isChosen: boolean;
  onChoose: (driverUid: string) => void;
};

function DriverCard({ option, isChosen, onChoose }: CardProps) {
  const isFree = isAvailable(option);
  const why = unavailableReason(option);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      disabled={!isFree}
      onClick={() => onChoose(option.driverUid)}
      className={cn(
        'press flex min-h-16 items-center gap-3 rounded-lg p-3 text-left transition-colors motion-fast',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
        isChosen
          ? 'bg-primary-soft inset-ring-2 inset-ring-primary'
          : 'bg-card inset-ring-[1.5px] inset-ring-border enabled:hover:bg-muted',
        // Not choosable, but still readable: the reason is the point of showing it.
        !isFree && 'bg-muted',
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
        {why && <span className="mt-0.5 block text-sm text-foreground">{why}</span>}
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
}

/**
 * The drivers on an approved shift as cards: the ones that can take the order come first and
 * the others after, each with the reason it cannot be picked.
 */
export function DriverChoice({ labelId, options, chosen, onChoose }: DriverChoiceProps) {
  const available = options.filter(isAvailable);
  const others = options.filter((option) => !isAvailable(option));
  const card = (option: DriverOption) => (
    <DriverCard
      key={option.driverUid}
      option={option}
      isChosen={option.driverUid === chosen}
      onChoose={onChoose}
    />
  );
  return (
    <div className="flex flex-col gap-3">
      {available.length === 0 ? (
        <p className="text-sm font-semibold">Ahora nadie puede tomar este pedido.</p>
      ) : (
        <div role="radiogroup" aria-labelledby={labelId} className="flex flex-col gap-2">
          {available.map(card)}
        </div>
      )}
      {others.length > 0 && (
        <>
          <p id={`${labelId}-others`} className="text-sm font-semibold text-muted-foreground">
            No disponibles ahora
          </p>
          <div
            role="radiogroup"
            aria-labelledby={`${labelId}-others`}
            className="flex flex-col gap-2"
          >
            {others.map(card)}
          </div>
        </>
      )}
    </div>
  );
}
