import { Pause, Play } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import type { Shift } from '@/domain/shifts/shift';
import { pauseShift, resumeShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { pauseCost } from '@/features/shifts/settlement-copy';
import { describeShiftError } from '@/features/shifts/shift-messages';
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
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const isPaused = shift.status === 'paused';

  const change = () =>
    void run(async () => {
      try {
        if (isPaused) await resumeShift(distributorId, shift.id, actor);
        else await pauseShift(distributorId, shift.id, actor);
        toast.success(
          isPaused
            ? `${shift.driverName} vuelve a recibir pedidos.`
            : `Pausaste a ${shift.driverName}.`,
        );
        setAsking(false);
        onDone();
      } catch (error) {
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
              disabled={!isOnline}
              onClick={change}
            >
              Pausar jornada
            </Button>
          </>
        }
      >
        <p className="mt-1 text-[0.9375rem] text-muted-foreground">{pauseCost(shift.driverName)}</p>
      </ConfirmPanel>
    );
  }
  return (
    <Button
      variant="line"
      size="sm"
      loading={isRunning}
      loadingLabel="Reanudando…"
      disabled={!isOnline}
      onClick={isPaused ? change : () => setAsking(true)}
      aria-label={`${isPaused ? 'Reanudar' : 'Pausar'} a ${shift.driverName}`}
    >
      {isPaused ? (
        <Play aria-hidden="true" strokeWidth={ICON_STROKE} />
      ) : (
        <Pause aria-hidden="true" strokeWidth={ICON_STROKE} />
      )}
      {isPaused ? 'Reanudar' : 'Pausar'}
    </Button>
  );
}
