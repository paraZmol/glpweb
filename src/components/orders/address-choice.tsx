import { Check, MapPin, Plus } from 'lucide-react';
import { Button } from '@/components/common/button';
import { StateChip } from '@/components/common/state-chip';
import { MAX_ADDRESSES_PER_USER } from '@/domain/tenancy/constants';
import type { Address } from '@/domain/tenancy/types';
import { GLYPH_STROKE, ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

type AddressChoiceProps = {
  addresses: readonly Address[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  /** Whether the distributor does not reach that address: said on the card, before choosing. */
  isOutside: (address: Address) => boolean;
};

/** The saved addresses as cards the person picks one of, and the way to add another. */
export function AddressChoice({
  addresses,
  selectedId,
  onSelect,
  onAdd,
  isOutside,
}: AddressChoiceProps) {
  return (
    <div className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label="Dirección de entrega"
        className="grid gap-3 lg:grid-cols-2"
      >
        {addresses.map((address) => {
          const isChosen = address.id === selectedId;
          return (
            <button
              key={address.id}
              type="button"
              role="radio"
              aria-checked={isChosen}
              onClick={() => onSelect(address.id)}
              className={cn(
                'press flex min-h-20 items-start gap-3 rounded-xl p-4 text-left transition-colors motion-fast',
                'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
                isChosen
                  ? 'bg-primary-soft inset-ring-2 inset-ring-primary'
                  : 'bg-card inset-ring-[1.5px] inset-ring-border hover:bg-muted',
              )}
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-card text-primary-text inset-ring-[1.5px] inset-ring-border"
              >
                {isChosen ? (
                  <Check className="size-4" strokeWidth={GLYPH_STROKE} />
                ) : (
                  <MapPin className="size-4" strokeWidth={ICON_STROKE} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold wrap-anywhere">{address.label}</span>
                <span className="block wrap-anywhere">{address.addressLine}</span>
                {address.reference && (
                  <span className="block text-sm text-muted-foreground wrap-anywhere">
                    {address.reference}
                  </span>
                )}
                {isOutside(address) && (
                  <StateChip state="danger" className="mt-2">
                    Fuera de la zona de reparto
                  </StateChip>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {addresses.length < MAX_ADDRESSES_PER_USER && (
        <Button variant="line" onClick={onAdd} className="self-start">
          <Plus aria-hidden="true" strokeWidth={ICON_STROKE} />
          Añadir otra dirección
        </Button>
      )}
    </div>
  );
}
