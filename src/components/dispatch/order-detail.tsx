import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { nextStatusesFor, type OrderActor } from '@/domain/orders/transitions';
import { useOrderHistory } from '@/features/orders/use-orders';
import { formatAge, ageMinutes, isLate, shortOrderId } from '@/features/orders/office-board';
import type { DriverOption } from '@/features/shifts/dispatch-drivers';
import { ICON_STROKE } from '@/lib/icons';
import { AccountBlock } from './account-block';
import { AssignPanel } from './assign-panel';
import { CancelPanel } from './cancel-panel';
import { OrderContactBlock } from './order-contact-block';
import { OrderLines } from './order-lines';
import { OrderLog } from './order-log';
import { OrderStatusChip } from './order-status-chip';

type OrderDetailProps = {
  distributorId: string;
  order: Order;
  contact: OrderContact | undefined;
  contactFailed: boolean;
  actor: OrderActor;
  /** False when the distributor is read-only: the order is shown, nothing moves. */
  canWrite: boolean;
  /** Drivers that could take it (the one that has it is left out). */
  drivers: readonly DriverOption[];
  driverNames: ReadonlyMap<string, string>;
  now: Date;
  onClose: () => void;
  /** Something was tried on the order: read the board again. `problem` is why it did not work. */
  onChanged: (problem?: string) => void;
};

type Step = 'view' | 'assign' | 'cancel';

/** One order of the board in full: who, where, what, its log and what the central may do. */
export function OrderDetail(props: OrderDetailProps) {
  const { distributorId, order, actor, canWrite, drivers, driverNames, now } = props;
  const [step, setStep] = useState<Step>('view');
  const history = useOrderHistory(distributorId, order.id);
  // The order is followed live and its log is read once: when somebody else moves the order
  // (the driver on the way, another person of the office), the log is read again.
  const { reload: reloadHistory } = history;
  const version = `${order.status}:${order.driverUid ?? ''}`;
  const seenVersion = useRef(version);
  useEffect(() => {
    if (seenVersion.current === version) return;
    seenVersion.current = version;
    reloadHistory();
  }, [version, reloadHistory]);
  const moves = nextStatusesFor(order, actor);
  const canGive = canWrite && moves.includes('assigned');
  const canCancel = canWrite && moves.includes('cancelled');
  const driverName = order.driverUid ? (driverNames.get(order.driverUid) ?? 'otra persona') : null;
  const back = () => setStep('view');
  const done = (problem?: string) => {
    // A refused change leaves the panel open with its message; the board reads again either way.
    if (!problem) back();
    history.reload();
    props.onChanged(problem);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Button variant="quiet" className="self-start lg:hidden" onClick={props.onClose}>
          <ArrowLeft aria-hidden="true" strokeWidth={ICON_STROKE} />
          Volver al tablero
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold tabular-nums">Pedido {shortOrderId(order.id)}</h2>
          <OrderStatusChip status={order.status} isLate={isLate(order, now)} />
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          Lleva {formatAge(ageMinutes(order, now))} · prometido en {order.promisedMinutes} min
          {driverName && ` · con ${driverName}`}
        </p>
        {order.outsideCoverage && (
          <InlineAlert tone="info">Fuera de tu zona de reparto.</InlineAlert>
        )}
      </div>
      {step === 'assign' && (
        <AssignPanel
          distributorId={distributorId}
          order={order}
          actor={actor}
          driverName={driverName}
          options={drivers}
          onCancel={back}
          onDone={done}
        />
      )}
      {step === 'cancel' && (
        <CancelPanel
          distributorId={distributorId}
          order={order}
          actor={actor}
          driverName={driverName}
          onBack={back}
          onDone={done}
        />
      )}
      {step === 'view' && (
        <>
          {(canGive || canCancel) && (
            <div className="flex scroll-mb-[calc(var(--bottom-nav-height)+1rem)] flex-wrap gap-3">
              {canGive && (
                <Button variant="primary" onClick={() => setStep('assign')}>
                  {order.status === 'assigned' ? 'Pasar a otra persona' : 'Asignar repartidor'}
                </Button>
              )}
              {canCancel && (
                <Button variant="line" onClick={() => setStep('cancel')}>
                  Cancelar pedido
                </Button>
              )}
            </div>
          )}
          <OrderContactBlock contact={props.contact} hasFailed={props.contactFailed} />
          <AccountBlock
            distributorId={distributorId}
            order={order}
            actor={actor}
            canWrite={canWrite}
          />
          <OrderLines order={order} />
          <section aria-labelledby="bitacora" className="flex flex-col gap-1">
            <h3 id="bitacora" className="font-heading text-lg font-bold">
              Bitácora
            </h3>
            <OrderLog
              entries={history.status === 'ready' ? history.data : null}
              hasFailed={history.status === 'error'}
              driverNames={driverNames}
              onRetry={history.reload}
            />
          </section>
        </>
      )}
    </div>
  );
}
