import { useId } from 'react';
import { FieldError } from '@/components/common/text-field';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Vehicle } from '@/domain/vehicles/vehicle';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { capacityText } from '@/components/vehicles/vehicle-list';

type VehicleChoiceProps = {
  /** The vehicles in use. */
  vehicles: readonly Vehicle[];
  value: string | null;
  error?: string;
  onChange: (vehicleId: string) => void;
};

/** "¿Con qué sales?": the vehicles in use as big cards, never a drop-down (design-craft §2). */
export function VehicleChoice({ vehicles, value, error, onChange }: VehicleChoiceProps) {
  const labelId = useId();
  return (
    <div data-invalid={error ? 'true' : undefined} tabIndex={error ? -1 : undefined}>
      <p id={labelId} className="mb-2 text-lg font-bold">
        ¿Con qué vehículo sales?
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid gap-3 sm:grid-cols-2">
        {vehicles.map((vehicle) => {
          const Icon = VEHICLE_KIND_ICONS[vehicle.kind];
          return (
            <button
              key={vehicle.id}
              type="button"
              role="radio"
              aria-checked={vehicle.id === value}
              onClick={() => onChange(vehicle.id)}
              className={cn(
                'press flex min-h-16 items-center gap-3 rounded-lg px-4 py-3 text-left motion-instant',
                'inset-ring-2 inset-ring-foreground/30',
                'aria-checked:bg-foreground aria-checked:text-background aria-checked:inset-ring-foreground',
              )}
            >
              <Icon aria-hidden="true" className="size-7 shrink-0" strokeWidth={ICON_STROKE} />
              <span className="min-w-0">
                <span className="block text-lg font-bold wrap-anywhere">{vehicle.name}</span>
                <span className="block text-[0.9375rem] font-semibold opacity-80">
                  {capacityText(vehicle.capacityCylinders)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {error && <FieldError id={`${labelId}-error`}>{error}</FieldError>}
    </div>
  );
}
