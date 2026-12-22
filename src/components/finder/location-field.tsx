import { MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { useAddressLookup } from '@/features/location/use-address-lookup';
import type { DeliveryLocation } from '@/features/location/use-delivery-location';
import { ICON_STROKE } from '@/lib/icons';
import type { RememberedLocation } from '@/lib/last-location';
import { cn } from '@/lib/utils';
import { LocationChoices } from './location-choices';

/** What the card calls the point: the address chosen, or where it came from. */
function titleOf(location: RememberedLocation | null): string {
  if (location === null) return 'Todavía no nos dijiste dónde';
  if (location.label) return location.label;
  return location.source === 'device' ? 'Tu ubicación actual' : 'Punto marcado en el mapa';
}

type LocationFieldProps = {
  delivery: DeliveryLocation;
  /** False when another button of the screen is already the main action. */
  isMainAction?: boolean;
  className?: string;
};

/**
 * "Entregar en" (PLAN 2.6, 4.8): where the search of distributors starts from. Without a point it
 * asks for the address; with a point it names it and lets the person change it.
 */
export function LocationField({ delivery, isMainAction = true, className }: LocationFieldProps) {
  const { location } = delivery;
  const lookup = useAddressLookup();
  // Editing belongs to the point on display: a new point closes the editor by itself.
  const [editing, setEditing] = useState<RememberedLocation | null>(null);
  const isChoosing = location === null || editing === location;
  const titleRef = useRef<HTMLParagraphElement>(null);
  const shownLocation = useRef(location);
  // The choices the focus was on are gone: it lands on the name of the point just chosen.
  useEffect(() => {
    if (shownLocation.current === location) return;
    shownLocation.current = location;
    if (location) titleRef.current?.focus();
  }, [location]);

  return (
    <section
      aria-label="Dónde entregar"
      className={cn('min-w-0 rounded-2xl bg-card p-4 shadow-raised', className)}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-text">
          <MapPin aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.8125rem] font-semibold text-muted-foreground">Entregar en</p>
          <p
            ref={titleRef}
            tabIndex={-1}
            className="line-clamp-2 font-heading text-lg leading-tight font-bold wrap-anywhere"
          >
            {titleOf(location)}
          </p>
        </div>
        {location && (
          <Button
            variant="soft"
            aria-expanded={isChoosing}
            onClick={() => setEditing(isChoosing ? null : location)}
          >
            Cambiar
          </Button>
        )}
      </div>
      {isChoosing && (
        <LocationChoices
          delivery={delivery}
          lookup={lookup}
          isMainAction={isMainAction}
          focusOnOpen={location !== null}
        />
      )}
    </section>
  );
}
