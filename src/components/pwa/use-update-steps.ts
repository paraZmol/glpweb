import { useEffect, useState } from 'react';
import { hasUnsavedWork } from '@/lib/pwa/edited-forms';
import { returnFocusToWork } from '@/lib/pwa/return-focus';
import { updateToNewVersion } from '@/lib/pwa/service-worker';

export type UpdateStep = 'offer' | 'confirm' | 'updating' | 'stalled' | 'later';

/** The new version takes over in a second or two; past this, something held it back. */
const UPDATE_STALL_MS = 10_000;

/**
 * Where the "new version" strip stands (PLAN 7.2) and what its two buttons do. `stalls` counts
 * the tries that did not take over, so the strip can say what to do when trying again fails.
 */
export function useUpdateSteps() {
  const [step, setStep] = useState<UpdateStep>('offer');
  const [stalls, setStalls] = useState(0);

  useEffect(() => {
    if (step !== 'updating') return undefined;
    const timer = window.setTimeout(() => {
      setStep('stalled');
      setStalls((count) => count + 1);
    }, UPDATE_STALL_MS);
    return () => window.clearTimeout(timer);
  }, [step]);

  const update = () => {
    setStep('updating');
    void updateToNewVersion();
  };
  /** "Actualizar" (or a new try): asks first if something typed would be lost. */
  const ask = () => (hasUnsavedWork() ? setStep('confirm') : update());
  /** "Seguir editando" or "Después": the button goes, the focus goes back to the work. */
  const stepBack = () => {
    setStep(step === 'confirm' ? 'offer' : 'later');
    returnFocusToWork();
  };
  return { step, stalls, update, ask, stepBack };
}
