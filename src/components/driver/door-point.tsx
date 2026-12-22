import { MapPinPlus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import { DOOR_POINT_WAIT_SECONDS, doorPointReadyAt } from '@/domain/customers/door-point';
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
const LINE = 'h-auto min-h-14 w-full rounded-lg py-3 text-balance whitespace-normal lg:w-fit';

/**
 * "Estoy en la puerta: guardar este punto" (PLAN 4.9): one reading of the GPS, never tracking.
 * The tap first says what the location is for, and only "Tomar la ubicación" makes the browser
 * ask for the permission (tracking-pwa §1). Below the way to get there, far from "Entregado".
 */
export function DoorPoint(props: DoorPointProps) {
  const { distributor, order, actor, isWritable, contactPhone, card } = props;
  const [isAsking, setAsking] = useState(false);
  // When this screen last saved the point: the card is not read again, and the wait counts from it.
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  // PLAN 4.9: a point is saved again 30 s after the last one at the soonest; the button counts down.
  const readyAt = doorPointReadyAt(savedAt ?? card.pointAt);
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
          card: { pointAt: savedAt ?? card.pointAt },
          now: new Date(),
        });
        setSavedAt(new Date());
      } catch (error) {
        setProblem(
          describeDoorPointError(
            error,
            readyAt ? formatTime(readyAt, DEFAULT_TIMEZONE) : undefined,
          ),
        );
      }
      setAsking(false);
    });

  return (
    // Room under it on a phone: the bar of "Entregado" is pinned over the bottom of the screen.
    <div className="flex flex-col gap-3 max-lg:mb-6">
      {savedAt && !problem && <InlineAlert tone="success">{DOOR_COPY.saved}</InlineAlert>}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking ? (
        <ConfirmPanel
          title={DOOR_COPY.button}
          stacked
          onEscape={() => setAsking(false)}
          className="scroll-mb-[calc(var(--bottom-nav-height)+10rem)]"
          actions={
            <>
              <Button
                variant="ink"
                size="lg"
                className="h-14 w-full rounded-lg"
                loading={isRunning}
                loadingLabel={DOOR_COPY.locating}
                disabled={!isOnline}
                onClick={take}
              >
                {DOOR_COPY.go}
              </Button>
              <button
                type="button"
                className="min-h-11 self-center rounded-sm px-2 font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
                onClick={() => setAsking(false)}
              >
                {DOOR_COPY.notNow}
              </button>
            </>
          }
        >
          <p className="mt-1 text-base text-muted-foreground">{DOOR_COPY.why}</p>
          {!isOnline && (
            <p className="mt-2 font-semibold">Sin conexión: no se puede guardar ahora.</p>
          )}
        </ConfirmPanel>
      ) : (
        <Button
          variant="line"
          size="lg"
          className={LINE}
          disabled={waitLeft > 0}
          focusableWhenDisabled={waitLeft > 0}
          onClick={() => setAsking(true)}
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
      )}
      <p className="text-base text-muted-foreground">{DOOR_COPY.under(distributor.name)}</p>
    </div>
  );
}
