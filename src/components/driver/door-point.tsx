import { useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import { DOOR_COPY } from '@/features/customers/book-messages';
import { useFocusBack } from '@/lib/use-focus-back';
import { useOnlineStatus } from '@/lib/use-online-status';
import { DoorButton } from './door-button';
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
  /** The point was saved: the card is read again, with it. */
  onSaved?: () => void;
};

// On a phone the question, and what went wrong, scroll clear of the bar of "Entregado" pinned over
// the bottom bar: the line that says why (up to three lines) and the 72 px button. The bottom bar
// itself, and 1 rem, are already kept free by the page (`scroll-padding-bottom` on `html`).
const CLEAR_OF_THE_BAR = 'max-lg:scroll-mb-48';

/**
 * "Estoy en la puerta: guardar este punto" (PLAN 4.9): one tap, one reading of the GPS, never
 * tracking. What the location is for stays written under the button, so it is read before the
 * browser asks for the permission (tracking-pwa §1). Right under the address, far from "Entregado":
 * at the door the way to get there matters less, and the button must be seen without scrolling.
 */
export function DoorPoint(props: DoorPointProps) {
  const { distributor, order, actor, isWritable, contactPhone, card, onSaved } = props;
  const underId = useId();
  const isOnline = useOnlineStatus();
  const door = useDoorPoint({
    distributorId: distributor.id,
    order,
    driverUid: actor.uid,
    isWritable,
    contactPhone,
    card,
    onSaved,
  });
  // Whatever closes the question (Esc, "Reintentar", "Guardar igual"), the keyboard goes back to
  // the button, which then says what follows: searching, or the wait before the next point.
  const [doorRef, armDoor] = useFocusBack<HTMLButtonElement>();
  // A long address pushes the door down: what went wrong is brought whole into view.
  const problemRef = useRef<HTMLDivElement>(null);
  const isReduced = useReducedMotion() ?? false;
  const { problem } = door;
  useEffect(() => {
    if (!problem) return;
    const behavior = isReduced ? 'auto' : 'smooth';
    problemRef.current?.scrollIntoView({ block: 'nearest', behavior });
  }, [problem, isReduced]);
  const back = (then: () => void) => () => {
    armDoor();
    then();
  };

  return (
    <div className="flex flex-col gap-3">
      {door.isSaved && !door.problem && (
        <InlineAlert tone="success">{DOOR_COPY.saved(distributor.name)}</InlineAlert>
      )}
      {door.problem && (
        <div ref={problemRef} className={CLEAR_OF_THE_BAR}>
          <InlineAlert tone={door.problem.isWait ? 'warning' : 'error'}>
            {door.problem.text}
          </InlineAlert>
        </div>
      )}
      {door.doubtfulMeters !== null ? (
        <ConfirmPanel
          className={CLEAR_OF_THE_BAR}
          title={DOOR_COPY.imprecise(door.doubtfulMeters)}
          onEscape={back(door.dismiss)}
          actions={
            <>
              <Button variant="line" size="lg" onClick={back(door.take)}>
                {DOOR_COPY.retry}
              </Button>
              <Button variant="ink" size="lg" disabled={!isOnline} onClick={back(door.saveAnyway)}>
                {DOOR_COPY.saveAnyway}
              </Button>
            </>
          }
        >
          {null}
        </ConfirmPanel>
      ) : (
        <DoorButton
          ref={doorRef}
          isRunning={door.isRunning}
          waitLeft={door.waitLeft}
          isOnline={isOnline}
          describedBy={underId}
          onTake={door.take}
        />
      )}
      {!isOnline && <p className="font-semibold">{DOOR_COPY.offline}</p>}
      {/* Always in view before the tap: what the one reading is for (docs/legal §3b). */}
      <p id={underId} className="text-base text-muted-foreground">
        {DOOR_COPY.under}
      </p>
    </div>
  );
}
