import { LoaderCircle, MapPinPlus } from 'lucide-react';
import { type Ref, useId } from 'react';
import { Button } from '@/components/common/button';
import { DOOR_COPY } from '@/features/customers/book-messages';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

type DoorButtonProps = {
  /** The GPS is searching, or the point is on its way. */
  isRunning: boolean;
  /** Seconds until a point can be saved again; 0 when it can. */
  waitLeft: number;
  isOnline: boolean;
  /** The id of the text under it, which says what the one reading is for. */
  describedBy: string;
  onTake: () => void;
  ref?: Ref<HTMLButtonElement>;
};

// Secondary to "Cómo llegar" (ink) but never faint: a contoured card-white button in ink, 56 px.
const LINE =
  'h-auto min-h-14 w-full rounded-lg border-2 border-foreground py-3 inset-ring-0 text-balance whitespace-normal lg:w-fit';
const LAYER = 'col-start-1 row-start-1 inline-flex items-center justify-center gap-2';
// While it searches it still takes the presses (and ignores them), and the words stay readable.
const BUSY = 'select-none data-disabled:pointer-events-auto data-disabled:opacity-100';

/**
 * "Estoy en la puerta: guardar este punto". The search for the GPS can take seconds: it is said in
 * words next to the ring, not with the ring alone; the wait before the next point counts down.
 */
export function DoorButton({
  isRunning,
  waitLeft,
  isOnline,
  describedBy,
  onTake,
  ref,
}: DoorButtonProps) {
  const isWaiting = waitLeft > 0;
  const waiting = DOOR_COPY.waiting(waitLeft);
  const isOff = isWaiting || !isOnline;
  const nameId = useId();
  const timerId = useId();
  return (
    <Button
      ref={ref}
      variant="line"
      size="lg"
      className={cn(LINE, isRunning && BUSY)}
      disabled={isRunning || isOff}
      focusableWhenDisabled={isRunning || isOff}
      aria-busy={isRunning || undefined}
      // The countdown is a timer, which lends no name to the button: the name reads both texts.
      aria-labelledby={isWaiting && !isRunning ? `${nameId} ${timerId}` : undefined}
      aria-describedby={describedBy}
      onClick={onTake}
    >
      {/* Both faces share one cell: the button keeps its size while it searches. */}
      <span className="grid">
        <span className={cn(LAYER, isRunning && 'invisible')}>
          <MapPinPlus aria-hidden="true" strokeWidth={ICON_STROKE} />
          {/* While it waits it still says what it is; the countdown goes under its name. */}
          <span className="flex flex-col items-center">
            <span id={nameId}>{DOOR_COPY.button}</span>
            {/* A space between the two texts: read as words, not "puntoDisponible". */}
            {isWaiting && ' '}
            {isWaiting && (
              <span id={timerId} role="timer" className="text-base font-semibold tabular-nums">
                {waiting}
              </span>
            )}
          </span>
        </span>
        <span className={cn(LAYER, !isRunning && 'invisible')}>
          <LoaderCircle aria-hidden="true" className="animate-spin" strokeWidth={ICON_STROKE} />
          {DOOR_COPY.locating}
        </span>
      </span>
    </Button>
  );
}
