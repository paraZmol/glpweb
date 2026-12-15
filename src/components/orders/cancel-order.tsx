import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { Order } from '@/domain/orders/order';
import { isWithDriver } from '@/domain/orders/status';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { cancelMyOrder } from '@/features/orders/order-actions';
import {
  ASSIGNED_CANCEL_NO_PHONE,
  assignedCancelNotice,
  CANCEL_QUESTION,
  CANCELLED_BY_CUSTOMER,
} from '@/features/orders/order-copy';
import { describeOrderError } from '@/features/orders/order-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type CancelOrderProps = {
  distributor: Pick<PublicDistributor, 'id' | 'name' | 'contactPhone'>;
  order: Order;
  uid: string;
  /** Called after the attempt, whatever came of it: the order is read again. */
  onDone: () => void;
};

/**
 * The customer cancels while nobody has the order (PLAN 4.6). Once it has a driver the screen
 * says to call instead. The question comes first (ui-system §8): cancelling cannot be undone.
 */
export function CancelOrder({ distributor, order, uid, onDone }: CancelOrderProps) {
  const [isAsking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  if (isWithDriver(order.status)) {
    return (
      <InlineAlert tone="info">
        {distributor.contactPhone
          ? assignedCancelNotice(distributor.name, formatPhone(distributor.contactPhone))
          : ASSIGNED_CANCEL_NO_PHONE}
      </InlineAlert>
    );
  }
  if (order.status !== 'pending') return null;
  if (!isAsking) {
    return (
      <div className="flex flex-col gap-3 border-t pt-6">
        {failure && <InlineAlert tone="error">{failure}</InlineAlert>}
        <Button
          variant="line"
          className="self-start"
          onClick={() => {
            setFailure(null);
            setAsking(true);
          }}
        >
          Cancelar pedido
        </Button>
      </div>
    );
  }
  const confirm = () =>
    void run(async () => {
      try {
        await cancelMyOrder(distributor.id, order, { uid, role: 'customer' });
        toast.success(CANCELLED_BY_CUSTOMER);
      } catch (error) {
        setFailure(describeOrderError(error));
      } finally {
        setAsking(false);
        onDone();
      }
    });
  return (
    <ConfirmPanel
      title={CANCEL_QUESTION}
      actions={
        <>
          <Button variant="line" onClick={() => setAsking(false)}>
            Conservar mi pedido
          </Button>
          <Button
            variant="ink"
            loading={isRunning}
            loadingLabel="Cancelando…"
            disabled={!isOnline}
            onClick={confirm}
          >
            Cancelar pedido
          </Button>
        </>
      }
    >
      {!isOnline && (
        <p className="mt-2 text-sm font-semibold">Sin conexión: no se puede cancelar ahora.</p>
      )}
    </ConfirmPanel>
  );
}
