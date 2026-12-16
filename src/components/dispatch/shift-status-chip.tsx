import { ClipboardCheck, Clock, XCircle } from 'lucide-react';
import { StateChip, type SystemState } from '@/components/common/state-chip';
import type { ShiftStatus } from '@/domain/shifts/status';
import { SHIFT_STATUS_LABELS } from '@/features/shifts/shift-messages';

const LOOK: Record<ShiftStatus, { state: SystemState; icon?: typeof Clock }> = {
  requested: { state: 'paused', icon: Clock },
  approved: { state: 'free' },
  paused: { state: 'paused' },
  closing: { state: 'busy', icon: ClipboardCheck },
  rejected: { state: 'danger', icon: XCircle },
  closed: { state: 'offline', icon: ClipboardCheck },
};

/** Where a shift stands, for the office, in the system's state colours (never the brand's). */
export function ShiftStatusChip({ status }: { status: ShiftStatus }) {
  const { state, icon } = LOOK[status];
  return (
    <StateChip state={state} {...(icon ? { icon } : {})}>
      {SHIFT_STATUS_LABELS[status]}
    </StateChip>
  );
}
