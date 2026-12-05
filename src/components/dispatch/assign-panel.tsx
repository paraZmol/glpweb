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
import type { DriverOption } from '@/features/shifts/dispatch-drivers';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { DriverChoice } from './driver-choice';
import { NoteField } from './note-field';

type AssignPanelProps = {
  distributorId: string;
  order: Order;
  actor: OrderActor;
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
  const isNoteMissing = isReassignment && !isOrderNote(note.trim());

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
        />
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {!isOnline && <InlineAlert tone="info">Sin conexión: no se puede asignar ahora.</InlineAlert>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          loading={isRunning}
          loadingLabel="Asignando…"
          disabled={!chosen || isNoteMissing || !isOnline}
          onClick={confirm}
        >
          {isReassignment ? 'Pasar el pedido' : 'Asignar pedido'}
        </Button>
        <Button variant="line" onClick={onCancel}>
          Volver
        </Button>
      </div>
    </div>
  );
}
