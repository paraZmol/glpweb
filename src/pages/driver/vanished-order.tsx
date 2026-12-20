import type { ReactNode } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { LostOrder } from '@/components/driver/lost-order';
import type { Distributor } from '@/domain/tenancy/types';
import { useLostOrderNotice } from '@/features/notices/use-notices';
import { isLostOrder } from '@/features/orders/carried-order';
import { useOrder } from '@/features/orders/use-orders';

type VanishedOrderProps = {
  distributor: Distributor;
  uid: string;
  orderId: string;
  onBack: () => void;
  /** What the driver sees when the order was theirs and is closed (delivered): the pending list. */
  whenDone: ReactNode;
};

/**
 * The order in hand left the driver's list. One read tells why: delivered by the driver itself
 * (nothing to say), or changed by the central (cancelled, or given to someone else, which the
 * rules answer as "denied"): the message and the way out.
 */
export function VanishedOrder({ distributor, uid, orderId, onBack, whenDone }: VanishedOrderProps) {
  const order = useOrder(distributor.id, orderId);
  const isLost = isLostOrder(order, uid);
  useLostOrderNotice(isLost ? orderId : null);
  if (isLost) return <LostOrder centralPhone={distributor.contactPhone} onBack={onBack} />;
  if (order.status === 'ready') return whenDone;
  if (order.status === 'error') {
    return (
      <ErrorState
        title="No pudimos confirmar qué pasó con tu pedido."
        description="Revisa la señal y vuelve a intentar."
        onRetry={order.reload}
        error={order.error}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  return (
    <LoadingRegion label="Revisando tu pedido" className="flex max-w-2xl flex-col gap-4">
      <Bone className="h-40 w-full rounded-lg" />
    </LoadingRegion>
  );
}
