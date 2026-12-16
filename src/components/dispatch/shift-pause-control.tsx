import { Pause, Play } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { ShiftChangeError } from '@/domain/shifts/errors';
import type { Shift } from '@/domain/shifts/shift';
import { pauseShift, resumeShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { pauseCost } from '@/features/shifts/settlement-copy';
import { describeShiftError, pauseWaitNotice } from '@/features/shifts/shift-messages';
import { usePauseWait } from '@/features/shifts/use-pause-wait';
import { ICON_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type ShiftPauseControlProps = {
  distributorId: string;
  shift: Shift;
  actor: ShiftActor;
  /** After the attempt; `problem` is why it failed (the board listens, so it updates by itself). */
  onDone: (problem?: string) => void;
};

/**
 * The office pauses a driver that is out, or resumes it (PLAN 5.3, docs/legal/avisos-pedidos.md
 * §9.5). Pausing asks first, saying what it costs; resuming does not (it only gives back).
 */
export function ShiftPauseControl({ distributorId, shift, actor, onDone }: ShiftPauseControlProps) {
  const [isAsking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [refusedAt, setRefusedAt] = useState<Date | null>(null);
  const waitLeft = usePauseWait(shift.updatedAt, refusedAt);
  const waitId = useId();
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const isPaused = shift.status === 'paused';
  // Someone else paused it while the panel was open: the panel no longer has a job, so it
  // closes and says so instead of letting "Pausar jornada" resume (PLAN §11, flow-tester).
  if (isAsking && isPaused) {
    setAsking(false);
    setNote(`${shift.driverName} ya está en pausa.`);
  }
  if (note && !isPaused) setNote('');
  // The rules want some seconds between two changes: the button waits and says how long.
  const wait = isPaused && waitLeft > 0 && (
    <span id={waitId} className="sr-only">
      {pauseWaitNotice(true, waitLeft)}
    </span>
  );

  // The intent is fixed by the button that was pressed, never re-read from a live status.
  const change = (intent: 'pause' | 'resume') =>
    void run(async () => {
      try {
        if (intent === 'resume') await resumeShift(distributorId, shift.id, actor);
        else await pauseShift(distributorId, shift.id, actor);
        toast.success(
          intent === 'resume'
            ? `${shift.driverName} vuelve a recibir pedidos.`
            : `Pausaste a ${shift.driverName}.`,
        );
        setAsking(false);
        onDone();
      } catch (error) {
        if (error instanceof ShiftChangeError && error.reason === 'tooSoon') {
          // Too soon by the server's clock: wait again from now instead of saying "error".
          setRefusedAt(new Date());
          return;
        }
        setAsking(false);
        onDone(describeShiftError(error));
      }
    });

  if (isAsking) {
    return (
      <ConfirmPanel
        title={`¿Pausar a ${shift.driverName}?`}
        className="basis-full"
        actions={
          <>
            <Button variant="line" size="sm" disabled={isRunning} onClick={() => setAsking(false)}>
              Volver
            </Button>
            <Button
              variant="ink"
              size="sm"
              loading={isRunning}
              loadingLabel="Pausando…"
              disabled={!isOnline || waitLeft > 0}
              onClick={() => change('pause')}
            >
              Pausar jornada
            </Button>
          </>
        }
      >
        <p className="mt-1 text-[0.9375rem] text-muted-foreground">{pauseCost(shift.driverName)}</p>
        {waitLeft > 0 && (
          <p className="mt-2 text-[0.9375rem] font-semibold tabular-nums">
            {pauseWaitNotice(false, waitLeft)}
          </p>
        )}
      </ConfirmPanel>
    );
  }
  return (
    <>
      <Button
        variant="line"
        size="sm"
        loading={isRunning}
        loadingLabel="Reanudando…"
        disabled={!isOnline || (isPaused && waitLeft > 0)}
        onClick={isPaused ? () => change('resume') : () => setAsking(true)}
        aria-label={`${isPaused ? 'Reanudar' : 'Pausar'} a ${shift.driverName}`}
        aria-describedby={wait ? waitId : undefined}
      >
        {isPaused ? (
          <Play aria-hidden="true" strokeWidth={ICON_STROKE} />
        ) : (
          <Pause aria-hidden="true" strokeWidth={ICON_STROKE} />
        )}
        {isPaused ? 'Reanudar' : 'Pausar'}
        {isPaused && waitLeft > 0 && <span className="tabular-nums">· {waitLeft} s</span>}
        {wait}
      </Button>
      <p role="status" className="basis-full text-[0.9375rem] text-muted-foreground empty:hidden">
        {note}
      </p>
    </>
  );
}
