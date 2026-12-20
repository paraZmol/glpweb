import { RefreshCw } from 'lucide-react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { bannerVariants } from '@/lib/motion';
import { isNewVersionWaiting, subscribeNewVersion } from '@/lib/pwa/service-worker';
import { AREA_HOME } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { type UpdateStep, useUpdateSteps } from './use-update-steps';

/** What the strip says and what its main button reads, at each moment it can be read. */
const COPY = {
  offer: { text: 'Hay una versión nueva de Hornilla.', action: 'Actualizar' },
  confirm: {
    text: 'Lo que escribiste y no enviaste se perderá si actualizas ahora.',
    action: 'Actualizar igual',
  },
  updating: { text: 'Actualizando Hornilla…', action: 'Actualizar' },
  stalled: {
    text: 'La actualización está tardando más de lo normal.',
    action: 'Intentar de nuevo',
  },
} as const satisfies Record<Exclude<UpdateStep, 'later'>, unknown>;

/** The driver ambient draws its secondary buttons with a 2 px ink contour (ui-system §13). */
const DRIVER_CONTOUR = 'inset-ring-2 inset-ring-foreground';

const STALLED_AGAIN = 'Si sigue igual, cierra y abre Hornilla.';

const isAreaHome = (pathname: string) => Object.values(AREA_HOME).includes(pathname);
const isDriverPath = (pathname: string) =>
  pathname === AREA_HOME.driver || pathname.startsWith(`${AREA_HOME.driver}/`);

/**
 * A strip in the flow sits above the screen: someone who scrolled down and comes back to the
 * home of their area is brought up to it, whole (the scroll kept on going back would leave it
 * cut or out of sight).
 */
function useShownAtAreaHome(isOpen: boolean, pathname: string) {
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isOpen || !isAreaHome(pathname)) return undefined;
    // After the scroll position of the arriving screen was put back.
    const frame = requestAnimationFrame(() => {
      if ((strip.current?.getBoundingClientRect().top ?? 0) < 0) window.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, pathname]);
  return strip;
}

/**
 * "Hay una versión nueva" (PLAN 7.2, tracking-pwa §5): the new version waits for the person.
 * Nothing reloads on its own, so a delivery or a half-written form is never cut; if something
 * was typed and not sent, "Actualizar" asks first. A strip in the flow, like the storage
 * notice: it pushes the screen down and covers nothing. "Después" hides it until the next visit.
 * If the new version does not take over in time, "Actualizando…" gives way to a new try. On the
 * driver's routes its buttons take the 56 px of that ambient (ui-system §13). While it asks, the
 * safe answer ("Seguir editando") carries the weight and the one that loses the work is outlined,
 * and the focus moves to the safe one: a second Enter keeps what was typed instead of losing it.
 */
export function UpdateNotice() {
  const isWaiting = useSyncExternalStore(subscribeNewVersion, isNewVersionWaiting, () => false);
  const { step, stalls, update, ask, stepBack } = useUpdateSteps();
  const { pathname } = useLocation();
  const variants = bannerVariants(useReducedMotion() ?? false);
  const isOpen = isWaiting && step !== 'later';
  const strip = useShownAtAreaHome(isOpen, pathname);
  const isDriver = isDriverPath(pathname);
  const isConfirming = step === 'confirm';
  const keepEditing = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isConfirming) keepEditing.current?.focus();
  }, [isConfirming]);
  const copy = COPY[step === 'later' ? 'offer' : step];
  const size = isDriver ? 'lg' : 'sm';
  const fill = isDriver ? 'flex-auto px-5 sm:flex-none' : undefined;

  return (
    <div aria-live="polite">
      <AnimatePresence initial={false}>
        {isOpen && (
          <m.section
            ref={strip}
            aria-label="Versión nueva"
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            className="bg-flame-soft text-foreground"
          >
            <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 lg:px-8">
              <div
                className={cn(
                  'min-w-0 flex-1 basis-56 font-semibold',
                  isDriver ? 'text-base' : 'text-sm',
                )}
              >
                <p className="flex items-center gap-2">
                  <RefreshCw
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0 text-flame-text',
                      step === 'updating' && 'motion-safe:animate-spin',
                    )}
                    strokeWidth={ICON_STROKE}
                  />
                  {copy.text}
                </p>
                {step === 'stalled' && stalls > 1 && <p className="mt-1 pl-6">{STALLED_AGAIN}</p>}
              </div>
              <div
                className={cn(
                  'flex items-center',
                  isDriver ? 'w-full flex-wrap gap-3 sm:w-auto' : 'shrink-0 gap-2',
                )}
              >
                {step !== 'updating' && (
                  <Button
                    ref={keepEditing}
                    variant={isConfirming ? 'ink' : 'quiet'}
                    size={size}
                    className={fill}
                    onClick={stepBack}
                  >
                    {isConfirming ? 'Seguir editando' : 'Después'}
                  </Button>
                )}
                <Button
                  variant={isConfirming ? 'line' : 'ink'}
                  size={size}
                  className={cn(fill, isConfirming && isDriver && DRIVER_CONTOUR)}
                  loading={step === 'updating'}
                  loadingLabel="Actualizando…"
                  onClick={isConfirming ? update : ask}
                >
                  {copy.action}
                </Button>
              </div>
            </div>
          </m.section>
        )}
      </AnimatePresence>
    </div>
  );
}
