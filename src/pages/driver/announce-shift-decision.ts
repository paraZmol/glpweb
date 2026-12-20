import { toast } from 'sonner';
import type { DecisionNotice } from '@/features/shifts/shift-decision';
import { signalAttention } from '@/lib/attention';

/**
 * Tells the driver the office answered the shift that was waiting: a notice, with the sound and
 * the vibration of the app (PLAN 7.4) where the device allows them.
 */
export function announceShiftDecision(notice: DecisionNotice): void {
  if (notice.kind === 'approved') toast.success(notice.message);
  else toast.error(notice.message);
  signalAttention();
}
