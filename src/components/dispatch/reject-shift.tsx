import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { REJECTION_NOTE_MAX_LENGTH } from '@/domain/shifts/constants';
import { prepareRejectionNote } from '@/domain/shifts/decision';
import type { Shift } from '@/domain/shifts/shift';
import { rejectShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { describeShiftError, describeShiftIssue } from '@/features/shifts/shift-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { NoteField } from './note-field';

type RejectShiftProps = {
  distributorId: string;
  shift: Shift;
  actor: ShiftActor;
  onBack: () => void;
  /** The attempt is over; `problem` says why it did not go through (the list is read again). */
  onDone: (problem?: string) => void;
};

/** Says no to a departure, with the reason the driver will read when it opens the app. */
export function RejectShift({ distributorId, shift, actor, onBack, onDone }: RejectShiftProps) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  const reject = () => {
    const checked = prepareRejectionNote(note);
    setError(checked.ok ? null : describeShiftIssue(checked.issues[0]!));
    if (!checked.ok) return;
    void run(async () => {
      setProblem(null);
      try {
        await rejectShift(distributorId, shift.id, actor, note);
        toast.success(`Rechazaste la salida de ${shift.driverName}.`);
        onDone();
      } catch (failure) {
        const message = describeShiftError(failure);
        setProblem(message);
        onDone(message);
      }
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-4">
      <NoteField
        label="Por qué no sale"
        value={note}
        onChange={setNote}
        maxLength={REJECTION_NOTE_MAX_LENGTH}
        hint="Quien reparte lo lee y puede pedir otra jornada."
        {...(error ? { error } : {})}
      />
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="ink"
          loading={isRunning}
          loadingLabel="Rechazando…"
          disabled={!isOnline}
          onClick={reject}
        >
          Rechazar jornada
        </Button>
        <Button variant="line" onClick={onBack}>
          Volver
        </Button>
      </div>
    </div>
  );
}
