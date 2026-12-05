import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { ORDER_NOTE_MAX_LENGTH } from '@/domain/orders/constants';
import type { Order } from '@/domain/orders/order';
import { CANCEL_REASONS, type CancelReason, isOrderNote } from '@/domain/orders/reasons';
import type { OrderActor } from '@/domain/orders/transitions';
import { shortOrderId } from '@/features/orders/office-board';
import { driverLossWarning } from '@/features/orders/office-copy';
import { cancelOrder } from '@/features/orders/order-actions';
import { CANCEL_REASON_LABELS, describeOrderError } from '@/features/orders/order-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';
import { NoteField } from './note-field';

type CancelPanelProps = {
  distributorId: string;
  order: Order;
  actor: OrderActor;
  /** Who carries it now, by name; null when nobody does. */
  driverName: string | null;
  onBack: () => void;
  /** The attempt is over; `problem` says why it did not go through (the board is read again). */
  onDone: (problem?: string) => void;
};

const NOTE_REQUIRED = 'Cuenta qué pasó: con "Otro motivo" la nota es obligatoria.';
const NOTE_INVALID = `Escribe una nota de hasta ${ORDER_NOTE_MAX_LENGTH} caracteres, con letras o números.`;

/** The reason of a cancellation, from the list of the domain, and a note that only the log keeps. */
export function CancelPanel({
  distributorId,
  order,
  actor,
  driverName,
  onBack,
  onDone,
}: CancelPanelProps) {
  const warning = driverLossWarning(order.status, driverName, 'cancel');
  const legend = useId();
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [note, setNote] = useState('');
  const [isAsking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const text = note.trim();
  const noteError =
    reason === 'other' && text === ''
      ? NOTE_REQUIRED
      : text !== '' && !isOrderNote(text)
        ? NOTE_INVALID
        : undefined;
  const canAsk = reason !== null && !noteError;

  const confirm = () =>
    void run(async () => {
      if (!reason) return;
      try {
        await cancelOrder(distributorId, order, actor, reason, text === '' ? null : text);
        toast.success(`Cancelaste ${shortOrderId(order.id)}.`);
        onDone();
      } catch (error) {
        const message = describeOrderError(error);
        setProblem(message);
        setAsking(false);
        onDone(message);
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <h3 id={legend} className="font-heading text-lg font-bold">
        Cancelar {shortOrderId(order.id)}
      </h3>
      {warning && <InlineAlert tone="error">{warning}</InlineAlert>}
      <div role="radiogroup" aria-labelledby={legend} className="grid gap-2 sm:grid-cols-2">
        {CANCEL_REASONS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === reason}
            onClick={() => setReason(option)}
            className={cn(
              'press min-h-12 rounded-lg px-3 py-2 text-left font-semibold motion-instant',
              'inset-ring-[1.5px] inset-ring-input',
              'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
              'aria-checked:bg-foreground aria-checked:text-background aria-checked:inset-ring-foreground',
            )}
          >
            {CANCEL_REASON_LABELS[option]}
          </button>
        ))}
      </div>
      <NoteField
        label={reason === 'other' ? 'Nota (obligatoria)' : 'Nota (opcional)'}
        value={note}
        onChange={setNote}
        maxLength={ORDER_NOTE_MAX_LENGTH}
        hint="El cliente ve el motivo en su pedido; con «Otro motivo» ve también esta nota. No pongas datos personales."
        {...(noteError && note !== '' ? { error: noteError } : {})}
      />
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking ? (
        <ConfirmPanel
          title="¿Cancelar este pedido? No se puede deshacer."
          actions={
            <>
              <Button variant="line" onClick={() => setAsking(false)}>
                Conservar el pedido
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
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button variant="ink" disabled={!canAsk} onClick={() => setAsking(true)}>
            Cancelar pedido
          </Button>
          <Button variant="line" onClick={onBack}>
            Volver
          </Button>
        </div>
      )}
    </div>
  );
}
