import { MapPinPlus } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import { DOOR_COPY } from '@/features/customers/book-messages';
import { ICON_STROKE } from '@/lib/icons';
import { useOnlineStatus } from '@/lib/use-online-status';
import { useDoorPoint } from './use-door-point';

type DoorPointProps = {
  distributor: { id: string; name: string };
  order: Order;
  actor: Pick<OrderActor, 'uid'>;
  isWritable: boolean;
  /** The phone of the contact of the order, as stored. */
  contactPhone: string;
  /** The card of that phone: the button only exists when the person is in the book. */
  card: CustomerCard;
};

// Secondary to "Cómo llegar" (ink) but never faint: a contoured card-white button in ink, 56 px.
const LINE =
  'h-auto min-h-14 w-full rounded-lg border-2 border-foreground py-3 inset-ring-0 text-balance whitespace-normal lg:w-fit';

/**
 * "Estoy en la puerta: guardar este punto" (PLAN 4.9): one tap, one reading of the GPS, never
 * tracking. What the location is for stays written under the button, so it is read before the
 * browser asks for the permission (tracking-pwa §1). Below the way to get there, far from "Entregado".
 */
export function DoorPoint(props: DoorPointProps) {
  const { distributor, order, actor, isWritable, contactPhone, card } = props;
  const underId = useId();
  const isOnline = useOnlineStatus();
  const door = useDoorPoint({
    distributorId: distributor.id,
    order,
    driverUid: actor.uid,
    isWritable,
    contactPhone,
    card,
  });
  // PLAN 4.9: a point is saved again 30 s after the last one at the soonest; the button counts down.
  const isWaiting = door.waitLeft > 0;
  const waiting = DOOR_COPY.waiting(door.waitLeft);

  return (
    // Room under it on a phone: the bar of "Entregado" is pinned over the bottom of the screen.
    <div className="flex flex-col gap-3 max-lg:mb-6">
      {door.isSaved && !door.problem && (
        <InlineAlert tone="success">{DOOR_COPY.saved(distributor.name)}</InlineAlert>
      )}
      {door.problem && <InlineAlert tone="error">{door.problem}</InlineAlert>}
      {door.doubtfulMeters !== null ? (
        <ConfirmPanel
          title={DOOR_COPY.imprecise(door.doubtfulMeters)}
          onEscape={door.dismiss}
          actions={
            <>
              <Button variant="line" size="lg" onClick={door.take}>
                {DOOR_COPY.retry}
              </Button>
              <Button variant="ink" size="lg" disabled={!isOnline} onClick={door.saveAnyway}>
                {DOOR_COPY.saveAnyway}
              </Button>
            </>
          }
        >
          {null}
        </ConfirmPanel>
      ) : (
        <Button
          variant="line"
          size="lg"
          className={LINE}
          loading={door.isRunning}
          loadingLabel={DOOR_COPY.locating}
          disabled={isWaiting || !isOnline}
          focusableWhenDisabled={isWaiting || !isOnline}
          // The countdown is a timer, which lends no name to the button: it is said here.
          aria-label={isWaiting ? waiting : undefined}
          aria-describedby={underId}
          onClick={door.take}
        >
          <MapPinPlus aria-hidden="true" strokeWidth={ICON_STROKE} />
          {isWaiting ? (
            <span role="timer" className="tabular-nums">
              {waiting}
            </span>
          ) : (
            DOOR_COPY.button
          )}
        </Button>
      )}
      {!isOnline && <p className="font-semibold">{DOOR_COPY.offline}</p>}
      {/* Always in view before the tap: what the one reading is for (docs/legal §3b). */}
      <p id={underId} className="text-base text-muted-foreground">
        {DOOR_COPY.under}
      </p>
    </div>
  );
}
