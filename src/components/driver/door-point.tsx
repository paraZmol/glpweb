import { MapPinPlus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import { doorPointReadyAt } from '@/domain/customers/door-point';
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

const LINE =
  'h-auto min-h-12 w-full justify-center rounded-lg px-3 py-2 text-center text-[0.9375rem] text-balance whitespace-normal lg:w-fit';

/**
 * "Estoy en la puerta: guardar este punto" (PLAN 4.9): one reading of the GPS, never tracking.
 * The tap first says what the location is for, and only "Tomar la ubicación" makes the browser
 * ask for the permission (tracking-pwa §1). A quiet, soft button: below the way to get there and far from "Entregado".
 */
export function DoorPoint(props: DoorPointProps) {
  const { distributor, order, actor, isWritable, contactPhone, card } = props;
  const [isAsking, setAsking] = useState(false);
  // When this screen last saved the point: the card is not read again, and the wait counts from it.
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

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
        const readyAt = doorPointReadyAt(savedAt ?? card.pointAt);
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
    <div className="flex flex-col gap-3">
      {savedAt && !problem && <InlineAlert tone="success">{DOOR_COPY.saved}</InlineAlert>}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking ? (
        <ConfirmPanel
          title={DOOR_COPY.button}
          onEscape={() => setAsking(false)}
          actions={
            <>
              <Button variant="line" onClick={() => setAsking(false)}>
                {DOOR_COPY.notNow}
              </Button>
              <Button
                variant="ink"
                loading={isRunning}
                loadingLabel={DOOR_COPY.locating}
                disabled={!isOnline}
                onClick={take}
              >
                {DOOR_COPY.go}
              </Button>
            </>
          }
        >
          <p className="mt-1 text-base text-muted-foreground">{DOOR_COPY.why}</p>
          {!isOnline && (
            <p className="mt-2 font-semibold">Sin conexión: no se puede guardar ahora.</p>
          )}
        </ConfirmPanel>
      ) : (
        <Button variant="soft" size="md" className={LINE} onClick={() => setAsking(true)}>
          <MapPinPlus aria-hidden="true" strokeWidth={ICON_STROKE} />
          {DOOR_COPY.button}
        </Button>
      )}
      <p className="text-base text-muted-foreground">{DOOR_COPY.under(distributor.name)}</p>
    </div>
  );
}
