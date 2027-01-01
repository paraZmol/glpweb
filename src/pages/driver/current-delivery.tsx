import { useState } from 'react';
import { toast } from 'sonner';
import { DeliveryAction } from '@/components/driver/delivery-action';
import { CurrentOrder } from '@/components/driver/current-order';
import { DoorPoint } from '@/components/driver/door-point';
import { RefreshLine } from '@/components/orders/refresh-line';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import type { Payment } from '@/domain/orders/payment';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import { driverMove } from '@/features/orders/delivery-steps';
import {
  describeDeliveryError,
  isDeliveryWaitError,
  isStaleDeliveryError,
} from '@/features/orders/driver-messages';
import { tellDelivered } from '@/features/orders/delivery-notice';
import { advanceDelivery, deliverOrder } from '@/features/orders/order-actions';
import { useCustomerCard } from '@/features/customers/use-customer-book';
import { useKeptResource, useLastReady } from '@/lib/use-last-ready';
import { readsCustomerCard } from '@/domain/customers/door-point';
import { useOrderContact } from '@/features/orders/use-orders';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type CurrentDeliveryProps = {
  order: Order;
  distributor: Distributor;
  actor: OrderActor;
  isWritable: boolean;
  /** The live read is starting again: nothing is pressed until it lands. */
  isRefreshing: boolean;
  /** When the order in hand was last read live. */
  seenAt: Date | null;
  /** The order was changed behind our back, or "Actualizar": read what the driver carries again. */
  onStale: () => void;
  /** Just accepted on this screen: the step of the order takes the focus. */
  takesFocus?: boolean;
};

/** The order in hand: its contact, the next step the domain allows and the writes of it. */
export function CurrentDelivery({
  order,
  distributor,
  actor,
  isWritable,
  isRefreshing,
  seenAt,
  onStale,
  takesFocus,
}: CurrentDeliveryProps) {
  // Read again on every return to the screen (a call, the maps app, the keyboard leaving and
  // coming back): the copy held stays meanwhile, or the order shrank to a skeleton and moved
  // under what the person was reaching.
  const contact = useKeptResource(
    useOrderContact(distributor.id, order.id),
    `${distributor.id}:${order.id}`,
  );
  const phone = contact.status === 'ready' ? (contact.data?.customerPhone ?? '') : '';
  // PLAN 4.9: only a phone order leads to the book (in an app order the customer typed the phone).
  const readsCard =
    actor.role !== 'customer' &&
    readsCustomerCard({ uid: actor.uid, role: actor.role }, phone, { order, contactPhone: phone });
  const card = useCustomerCard(readsCard ? distributor.id : null, phone);
  // Read again when the driver comes back to the screen (the GPS prompt does that): the card
  // held meanwhile keeps "Estoy en la puerta" mounted while its reading is on its way.
  const stored = useLastReady(card, readsCard ? `${distributor.id}:${phone}` : null).data;
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [error, setError] = useState<string | null>(null);
  // The last "too soon" refusal of "Entregado": the wait starts again from it, once per order.
  const [waitRefusal, setWaitRefusal] = useState<{ orderId: string; at: Date } | null>(null);
  const refusedAt = waitRefusal?.orderId === order.id ? waitRefusal.at : null;
  const move = driverMove(order, actor);

  let blockedBy: string | null = null;
  if (!isWritable) blockedBy = 'La distribuidora está en solo lectura: el pedido no puede avanzar.';
  else if (!isOnline) blockedBy = 'Sin conexión: no se puede marcar todavía';

  const attempt = (write: () => Promise<void>, done: () => void) => {
    setError(null);
    void run(async () => {
      try {
        await write();
        done();
      } catch (failure) {
        setError(describeDeliveryError(failure, refusedAt !== null));
        if (isDeliveryWaitError(failure) && refusedAt === null) {
          setWaitRefusal({ orderId: order.id, at: new Date() });
        }
        if (isStaleDeliveryError(failure)) onStale();
      }
    });
  };

  const advance = (to: 'onTheWay' | 'arrived') =>
    attempt(
      () => advanceDelivery(distributor.id, order, actor, to),
      () => toast.success(to === 'onTheWay' ? 'Vas en camino.' : 'Avisamos que llegaste.'),
    );
  const deliver = (payment: Payment) =>
    attempt(
      () => deliverOrder(distributor.id, order, actor, payment),
      () => tellDelivered(`Entregado. Cobraste ${formatMoney(order.totalCents, order.currency)}.`),
    );

  return (
    <div className="flex flex-col gap-4">
      <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={onStale} />
      <CurrentOrder
        order={order}
        contact={contact}
        distributor={distributor}
        takesFocus={takesFocus}
        savedPoint={stored?.point ?? null}
        door={
          stored &&
          order.status === 'arrived' &&
          isWritable && (
            <DoorPoint
              distributor={distributor}
              order={order}
              actor={actor}
              isWritable={isWritable}
              contactPhone={phone}
              card={stored}
              // "Ir al punto guardado" shows the new point without a reload.
              onSaved={card.reload}
            />
          )
        }
        action={
          move && (
            // A new step is a new payment form: the fields never carry over.
            <DeliveryAction
              key={order.status}
              order={order}
              yapePlin={{ phone: distributor.yapePlinPhone, distributorName: distributor.name }}
              move={move}
              blockedBy={blockedBy}
              refusedAt={refusedAt}
              isRunning={isRunning || isRefreshing}
              error={error}
              onAdvance={advance}
              onDeliver={deliver}
            />
          )
        }
      />
    </div>
  );
}
