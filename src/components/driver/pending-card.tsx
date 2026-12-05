import { Check, Clock, MapPin } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/common/button';
import { distanceToZoneKm } from '@/domain/orders/contact';
import { formatDistanceKm } from '@/domain/geo/coordinates';
import type { GeoPoint } from '@/domain/geo/distance';
import { cylinderCount } from '@/domain/orders/lines';
import type { Order } from '@/domain/orders/order';
import { ageLabel } from '@/features/orders/order-age';
import { ICON_STROKE } from '@/lib/icons';
import { OrderLines } from './order-lines';

type PendingCardProps = {
  order: Order;
  /** The plant: the zone is told by how far it lies from it. */
  plant: GeoPoint;
  now: Date;
  /** Null when the distributor is read-only: nothing to press. */
  onAccept: (() => void) | null;
  isAccepting: boolean;
  /** Another order is being accepted: this one waits. */
  isLocked: boolean;
  /** Why this order cannot be taken by this driver (their load falls short); null when it can. */
  shortage?: string | null;
};

/**
 * One order up for grabs. Before it is the driver's it shows products, the zone (about 1 km wide,
 * told by its distance from the plant) and the promise; never name, phone or address (PLAN §11,
 * user 2026-11-22 (d)).
 */
export function PendingCard({
  order,
  plant,
  now,
  onAccept,
  isAccepting,
  isLocked,
  shortage = null,
}: PendingCardProps) {
  const reasonId = useId();
  const balloons = cylinderCount(order.lines);
  const distance = formatDistanceKm(distanceToZoneKm(plant, order.zone));
  return (
    <article className="flex w-full flex-col gap-4 rounded-lg border-2 border-foreground bg-card p-5 lg:p-6">
      <OrderLines order={order} />
      <ul className="flex flex-col gap-1.5 font-semibold">
        <li className="flex items-start gap-2">
          <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={ICON_STROKE} />
          <span>
            Zona a unos <span className="tabular-nums">{distance}</span> de la planta
            <span className="block text-[0.9375rem] font-normal text-muted-foreground">
              La dirección exacta la ves cuando aceptes.
            </span>
          </span>
        </li>
        <li className="flex items-center gap-2">
          <Clock aria-hidden="true" className="size-5 shrink-0" strokeWidth={ICON_STROKE} />
          <span>
            Prometido en <span className="tabular-nums">{order.promisedMinutes} min</span> · pedido{' '}
            {ageLabel(order.createdAt, now)}
          </span>
        </li>
      </ul>
      {onAccept && (
        <div className="mt-auto flex flex-col gap-2">
          <p className="text-[0.9375rem] font-semibold text-muted-foreground">
            Al aceptar, el pedido es tuyo hasta entregarlo.
          </p>
          {shortage && (
            <p id={reasonId} className="font-semibold">
              {shortage}
            </p>
          )}
          <Button
            variant="ink"
            size="lg"
            className="h-14 w-full rounded-lg"
            loading={isAccepting}
            loadingLabel="Aceptando…"
            disabled={isLocked || shortage !== null}
            aria-describedby={shortage ? reasonId : undefined}
            onClick={onAccept}
          >
            <Check aria-hidden="true" strokeWidth={ICON_STROKE} />
            Aceptar
            <span className="sr-only">
              {' '}
              este pedido de {balloons} {balloons === 1 ? 'balón' : 'balones'}
            </span>
          </Button>
        </div>
      )}
    </article>
  );
}
