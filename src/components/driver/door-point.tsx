import { MapPinPlus } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import {
  DOOR_POINT_WAIT_SECONDS,
  DoorPointError,
  doorPointReadyAt,
} from '@/domain/customers/door-point';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import { saveDoorPointAt } from '@/features/customers/book-actions';
import { DOOR_COPY, describeDoorPointError } from '@/features/customers/book-messages';
import { formatTime } from '@/lib/format-date';
import { requestCurrentPosition } from '@/lib/geolocation';
import { ICON_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { useSecondsUntil } from '@/lib/use-seconds-until';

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
  // The newest point this screen knows of: the one it saved, or the one the server said was saved
  // meanwhile (another tab). The card is not read again; the wait counts from it.
  const [lastPointAt, setLastPointAt] = useState<Date | null>(null);
  const [isSaved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  // PLAN 4.9: a point is saved again 30 s after the last one at the soonest; the button counts down.
  const pointAt = lastPointAt ?? card.pointAt;
  const readyAt = doorPointReadyAt(pointAt);
  const waitLeft = useSecondsUntil(readyAt, DOOR_POINT_WAIT_SECONDS);

  const take = () =>
    void run(async () => {
      setProblem(null);
      try {
        const point = await requestCurrentPosition();
        await saveDoorPointAt(distributor.id, {
          driverUid: actor.uid,
          // Only the driver's screen shows this button; the rules check the role again.
          role: 'driver',
          writable: isWritable,
          carried: { order, contactPhone },
          phone: contactPhone,
          point,
          card: { pointAt },
          now: new Date(),
        });
        setLastPointAt(new Date());
        setSaved(true);
      } catch (error) {
        setSaved(false);
        const fresher = error instanceof DoorPointError ? error.lastPointAt : null;
        if (fresher) setLastPointAt(fresher);
        const nextAt = doorPointReadyAt(fresher ?? pointAt);
        setProblem(
          describeDoorPointError(error, nextAt ? formatTime(nextAt, DEFAULT_TIMEZONE) : undefined),
        );
      }
    });

  return (
    // Room under it on a phone: the bar of "Entregado" is pinned over the bottom of the screen.
    <div className="flex flex-col gap-3 max-lg:mb-6">
      {isSaved && !problem && (
        <InlineAlert tone="success">{DOOR_COPY.saved(distributor.name)}</InlineAlert>
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      <Button
        variant="line"
        size="lg"
        className={LINE}
        loading={isRunning}
        loadingLabel={DOOR_COPY.locating}
        disabled={waitLeft > 0 || !isOnline}
        focusableWhenDisabled={waitLeft > 0 || !isOnline}
        aria-describedby={underId}
        onClick={take}
      >
        <MapPinPlus aria-hidden="true" strokeWidth={ICON_STROKE} />
        {waitLeft > 0 ? (
          <span role="timer" className="tabular-nums">
            {DOOR_COPY.waiting(waitLeft)}
          </span>
        ) : (
          DOOR_COPY.button
        )}
      </Button>
      {!isOnline && <p className="font-semibold">{DOOR_COPY.offline}</p>}
      {/* Always in view before the tap: what the one reading is for (docs/legal §3b). */}
      <p id={underId} className="text-base text-muted-foreground">
        {DOOR_COPY.under}
      </p>
    </div>
  );
}
