import { RefreshCw } from 'lucide-react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { bannerVariants } from '@/lib/motion';
import { hasUnsavedWork } from '@/lib/pwa/edited-forms';
import {
  isNewVersionWaiting,
  subscribeNewVersion,
  updateToNewVersion,
} from '@/lib/pwa/service-worker';

type Step = 'offer' | 'confirm' | 'updating' | 'stalled' | 'later';

/** The new version takes over in a second or two; past this, something held it back. */
const UPDATE_STALL_MS = 10_000;

/** What the strip says and what its main button reads, at each moment it can be read. */
const COPY = {
  offer: { text: 'Hay una versión nueva de Hornilla.', action: 'Actualizar' },
  confirm: {
    text: 'Tienes algo sin guardar en esta pantalla. Si actualizas ahora, se pierde.',
    action: 'Actualizar igual',
  },
  updating: { text: 'Actualizando Hornilla…', action: 'Actualizar' },
  stalled: {
    text: 'La actualización está tardando más de lo normal.',
    action: 'Intentar de nuevo',
  },
} as const;

/**
 * "Hay una versión nueva" (PLAN 7.2, tracking-pwa §5): the new version waits for the person.
 * Nothing reloads on its own, so a delivery or a half-written form is never cut; if something
 * was typed and not sent, "Actualizar" asks first. A strip in the flow, like the storage
 * notice: it pushes the screen down and covers nothing. "Después" hides it until the next visit.
 * If the new version does not take over in time, "Actualizando…" gives way to a new try.
 */
export function UpdateNotice() {
  const isWaiting = useSyncExternalStore(subscribeNewVersion, isNewVersionWaiting, () => false);
  const [step, setStep] = useState<Step>('offer');
  const variants = bannerVariants(useReducedMotion() ?? false);

  useEffect(() => {
    if (step !== 'updating') return undefined;
    const timer = window.setTimeout(() => setStep('stalled'), UPDATE_STALL_MS);
    return () => window.clearTimeout(timer);
  }, [step]);

  const update = () => {
    setStep('updating');
    void updateToNewVersion();
  };
  const ask = () => (hasUnsavedWork() ? setStep('confirm') : update());
  const isOpen = isWaiting && step !== 'later';
  const isConfirming = step === 'confirm';
  const copy =
    COPY[step === 'confirm' || step === 'stalled' || step === 'updating' ? step : 'offer'];

  return (
    <div aria-live="polite">
      <AnimatePresence initial={false}>
        {isOpen && (
          <m.section
            aria-label="Versión nueva"
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            className="bg-flame-soft text-foreground"
          >
            <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 lg:px-8">
              <p className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm font-semibold">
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
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => setStep(isConfirming ? 'offer' : 'later')}
                >
                  {isConfirming ? 'Seguir editando' : 'Después'}
                </Button>
                <Button
                  variant="ink"
                  size="sm"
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
