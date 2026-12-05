import { useState } from 'react';
import { toast } from 'sonner';
import { DeliveryAction } from '@/components/driver/delivery-action';
import { CurrentOrder } from '@/components/driver/current-order';
import { formatMoney } from '@/domain/money/format';
import type { Order } from '@/domain/orders/order';
import type { Payment } from '@/domain/orders/payment';
import type { OrderActor } from '@/domain/orders/transitions';
import type { Distributor } from '@/domain/tenancy/types';
import { driverMove } from '@/features/orders/delivery-steps';
import { describeDriverOrderError } from '@/features/orders/driver-messages';
import { advanceDelivery, deliverOrder } from '@/features/orders/order-actions';
import { useOrderContact } from '@/features/orders/use-orders';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type CurrentDeliveryProps = {
  order: Order;
  distributor: Distributor;
  actor: OrderActor;
  isWritable: boolean;
  /** The list is being read again after a write: nothing is pressed until it lands. */
  isRefreshing: boolean;
  /** The order moved: the screen reads what the driver carries again. */
  onChanged: () => void;
};

/** The order in hand: its contact, the next step the domain allows and the writes of it. */
export function CurrentDelivery({
  order,
  distributor,
  actor,
  isWritable,
  isRefreshing,
  onChanged,
}: CurrentDeliveryProps) {
  const contact = useOrderContact(distributor.id, order.id);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [error, setError] = useState<string | null>(null);
  const move = driverMove(order, actor);

  let blockedBy: string | null = null;
  if (!isWritable) blockedBy = 'La distribuidora está en solo lectura: el pedido no puede avanzar.';
  else if (!isOnline) blockedBy = 'Sin conexión: para avanzar el pedido necesitas internet.';

  const attempt = (write: () => Promise<void>, done: () => void) => {
    setError(null);
    void run(async () => {
      try {
        await write();
        done();
        onChanged();
      } catch (failure) {
        setError(describeDriverOrderError(failure));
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
      () => toast.success(`Entregado. Cobraste ${formatMoney(order.totalCents, order.currency)}.`),
    );

  return (
    <CurrentOrder
      order={order}
      contact={contact}
      distributor={distributor}
      action={
        move && (
          // A new step is a new payment form: the fields never carry over.
          <DeliveryAction
            key={order.status}
            order={order}
            move={move}
            blockedBy={blockedBy}
            isRunning={isRunning || isRefreshing}
            error={error}
            onAdvance={advance}
            onDeliver={deliver}
          />
        )
      }
    />
  );
}
