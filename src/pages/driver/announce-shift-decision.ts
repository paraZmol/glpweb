import { toast } from 'sonner';
import type { DecisionNotice } from '@/features/shifts/shift-decision';

/** How long the phone buzzes when the office answers: short, the driver may be on the bike. */
const VIBRATION_MS = 200;

/**
 * Tells the driver the office answered the shift that was waiting: a notice and, where the
 * device has it, a short vibration (iPhone browsers have none: nothing breaks there).
 */
export function announceShiftDecision(notice: DecisionNotice): void {
  if (notice.kind === 'approved') toast.success(notice.message);
  else toast.error(notice.message);
  try {
    navigator.vibrate?.(VIBRATION_MS);
  } catch {
    // A browser that refuses to vibrate (no user gesture yet) is no reason to fail.
  }
}
