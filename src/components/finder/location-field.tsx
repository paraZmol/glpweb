import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { formatCoordinates } from '@/domain/geo/coordinates';
import type { DeliveryLocation } from '@/features/location/use-delivery-location';
import { ICON_STROKE } from '@/lib/icons';
import type { LocationSource, RememberedLocation } from '@/lib/last-location';
import { cn } from '@/lib/utils';
import { LocationChoices } from './location-choices';

const SOURCE_LABELS: Record<LocationSource, string> = {
  device: 'Tu ubicación',
  manual: 'El punto que elegiste',
};

type LocationFieldProps = {
  delivery: DeliveryLocation;
  /** False when another button of the screen is already the main action. */
  isMainAction?: boolean;
  className?: string;
};

/**
 * "Entregar en" (PLAN 2.6, 4.8): where the search of distributors starts from. Without a point it
 * offers the ways of giving one; with a point it shows it and lets the person change it.
 */
export function LocationField({ delivery, isMainAction = true, className }: LocationFieldProps) {
  const { location } = delivery;
  // Editing belongs to the point on display: a new point closes the editor by itself.
  const [editing, setEditing] = useState<RememberedLocation | null>(null);
  const isChoosing = location === null || editing === location;

  return (
    <section
      aria-label="Dónde entregar"
      className={cn('rounded-2xl bg-card p-4 shadow-raised', className)}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-text">
          <MapPin aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.8125rem] font-semibold text-muted-foreground">Entregar en</p>
          <p className="truncate font-heading text-lg leading-tight font-bold">
            {location ? SOURCE_LABELS[location.source] : 'Todavía no nos dijiste dónde'}
          </p>
          {location && (
            <p className="truncate text-sm text-muted-foreground tabular-nums">
              {formatCoordinates(location.point)}
            </p>
          )}
        </div>
        {location && (
          <Button
            variant="soft"
            size="sm"
            aria-expanded={isChoosing}
            onClick={() => setEditing(isChoosing ? null : location)}
          >
            Cambiar
          </Button>
        )}
      </div>
      {isChoosing && <LocationChoices delivery={delivery} isMainAction={isMainAction} />}
    </section>
  );
}
