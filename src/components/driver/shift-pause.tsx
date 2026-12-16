import { Flag, Pause, Play } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLink } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { Shift } from '@/domain/shifts/shift';
import { pauseShift, resumeShift } from '@/features/shifts/shift-actions';
import { PAUSED_NOTICE } from '@/features/shifts/driver-shift-copy';
import { describeShiftError } from '@/features/shifts/shift-messages';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';

// The driver ambient's secondary buttons: 56 px, radius 16, a 2 px ink contour (ui-system §13).
export const DRIVER_SECONDARY = 'h-14 rounded-lg px-4 inset-ring-2 inset-ring-foreground';

type ShiftPauseProps = {
  shift: Pick<Shift, 'id' | 'status'>;
  distributorId: string;
  uid: string;
  isWritable: boolean;
  /** Read the shift again after a pause or a resume. */
  onChanged: () => void;
  /** Also offers the way to the end of the shift (on the home screen). */
  showEnd?: boolean;
};

/**
 * Pause and resume of a shift that is out (PLAN 5.3, avisos-pedidos §9.5): paused, the driver
 * reads that no new orders come and that the one in hand is still delivered. No reason asked.
 */
export function ShiftPause(props: ShiftPauseProps) {
  const { shift, distributorId, uid, isWritable, onChanged, showEnd = false } = props;
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [error, setError] = useState<string | null>(null);
  const isPaused = shift.status === 'paused';
  const canPress = isWritable && isOnline;

  const toggle = () => {
    setError(null);
    void run(async () => {
      const actor = { uid, role: 'driver' } as const;
      try {
        await (isPaused ? resumeShift : pauseShift)(distributorId, shift.id, actor);
        toast.success(isPaused ? 'Reanudaste tu jornada.' : 'Tu jornada está en pausa.');
      } catch (failure) {
        setError(describeShiftError(failure));
      }
      onChanged();
    });
  };

  return (
    <section
      aria-label="Pausa de la jornada"
      className={cn(
        'flex max-w-2xl flex-col gap-4',
        isPaused &&
          'rounded-lg border-2 border-foreground bg-[color-mix(in_srgb,var(--state-paused)_14%,var(--card))] p-5',
      )}
    >
      {isPaused && (
        <p className="flex items-start gap-3 text-xl font-extrabold text-balance">
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-state-paused text-state-paused-foreground">
            <Pause aria-hidden="true" className="size-6" strokeWidth={ICON_STROKE} />
          </span>
          {PAUSED_NOTICE}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        {(isWritable || isPaused) && (
          <Button
            variant={isPaused ? 'ink' : 'line'}
            size="lg"
            className={cn(DRIVER_SECONDARY, isPaused && 'inset-ring-0')}
            loading={isRunning}
            loadingLabel="Guardando…"
            disabled={!canPress}
            onClick={toggle}
          >
            {isPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {isPaused ? 'Reanudar' : 'Pausar jornada'}
          </Button>
        )}
        {showEnd && (
          <ButtonLink to={ROUTES.driverShift} variant="line" size="lg" className={DRIVER_SECONDARY}>
            <Flag aria-hidden="true" />
            Terminar jornada
          </ButtonLink>
        )}
      </div>
      {!isOnline && isWritable && (
        <p className="font-semibold">Sin conexión: para pausar o reanudar necesitas internet.</p>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
    </section>
  );
}
