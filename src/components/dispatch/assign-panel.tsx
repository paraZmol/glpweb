import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { ORDER_NOTE_MAX_LENGTH } from '@/domain/orders/constants';
import type { Order } from '@/domain/orders/order';
import { isOrderNote } from '@/domain/orders/reasons';
import type { OrderActor } from '@/domain/orders/transitions';
import { assignDriver } from '@/features/orders/order-actions';
import { describeOrderError } from '@/features/orders/order-messages';
import { shortOrderId } from '@/features/orders/office-board';
import { driverLossWarning } from '@/features/orders/office-copy';
import { type DriverOption, isAvailable } from '@/features/shifts/dispatch-drivers';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { DriverChoice } from './driver-choice';
import { NoteField } from './note-field';

type AssignPanelProps = {
  distributorId: string;
  order: Order;
  actor: OrderActor;
  /** Who carries it now, by name; null when nobody does. */
  driverName: string | null;
  /** Drivers on an approved shift, without the one that already has the order. */
  options: readonly DriverOption[];
  onCancel: () => void;
  /** After the attempt, whatever came of it: the board is read again. */
  /** The attempt is over; `problem` says why it did not go through (the board is read again). */
  onDone: (problem?: string) => void;
};

const NO_DRIVERS =
  'Ahora no hay repartidores con la jornada aprobada. Aprueba una jornada en "Jornadas" y vuelve.';

/** Gives the order to a driver, or takes it from one to give it to another (with the reason). */
export function AssignPanel({
  distributorId,
  order,
  actor,
  driverName,
  options,
  onCancel,
  onDone,
}: AssignPanelProps) {
  const isReassignment = order.status === 'assigned';
  const legend = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const warning = driverLossWarning(order.status, driverName, 'reassign');
  const isNoteMissing = isReassignment && !isOrderNote(note.trim());
  const missingId = useId();
  const missing = !chosen
    ? options.some(isAvailable)
      ? 'Elige a quién asignar.'
      : null
    : isNoteMissing
      ? 'Cuenta por qué lo cambias.'
      : null;
  const canConfirm = chosen !== null && !isNoteMissing && isOnline;

  const confirm = () =>
    void run(async () => {
      if (!chosen) return;
      setProblem(null);
      try {
        await assignDriver(
          distributorId,
          order,
          actor,
          chosen,
          isReassignment ? note.trim() : undefined,
        );
        toast.success(
          isReassignment ? 'Pasaste el pedido a otra persona.' : 'Asignaste el pedido.',
        );
        onDone();
      } catch (error) {
        const message = describeOrderError(error);
        setProblem(message);
        onDone(message);
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <h3 id={legend} className="font-heading text-lg font-bold">
        {isReassignment ? 'Pasar el pedido a otra persona' : `Asignar ${shortOrderId(order.id)}`}
      </h3>
      {warning && <InlineAlert tone="error">{warning}</InlineAlert>}
      {options.length === 0 ? (
        <InlineAlert tone="info">{NO_DRIVERS}</InlineAlert>
      ) : (
        <DriverChoice labelId={legend} options={options} chosen={chosen} onChoose={setChosen} />
      )}
      {isReassignment && (
        <NoteField
          label="Por qué lo cambias"
          value={note}
          onChange={setNote}
          maxLength={ORDER_NOTE_MAX_LENGTH}
          hint="Queda en la bitácora del pedido."
          readers
        />
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {!isOnline && <InlineAlert tone="info">Sin conexión: no se puede asignar ahora.</InlineAlert>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          loading={isRunning}
          loadingLabel="Asignando…"
          disabled={!canConfirm}
          aria-describedby={missing ? missingId : undefined}
          // A disabled button stays readable (AA) and says so: it is not "off", it is waiting.
          className="data-disabled:bg-muted data-disabled:text-muted-foreground data-disabled:opacity-100 data-disabled:inset-ring-[1.5px] data-disabled:inset-ring-border"
          onClick={confirm}
        >
          {isReassignment ? 'Pasar el pedido' : 'Asignar pedido'}
        </Button>
        <Button variant="line" onClick={onCancel}>
          Volver
        </Button>
        {missing && (
          <p id={missingId} className="self-center text-sm text-muted-foreground">
            {missing}
          </p>
        )}
      </div>
    </div>
  );
}
