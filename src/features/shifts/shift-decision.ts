import type { Shift } from '../../domain/shifts/shift';

// What the driver is told when the office answers a shift that was waiting (user 2026-12-06).

/** The shift is waiting for the office: the only state worth a live listener. */
export function isAwaitingDecision(shift: Shift | null | undefined): shift is Shift {
  return shift?.status === 'requested';
}

export interface DecisionNotice {
  kind: 'approved' | 'rejected';
  message: string;
}

/**
 * The notice for a shift seen waiting that now is approved or rejected, or null when nothing
 * changed in that way (first sight, another shift, any other change). The rejection carries the
 * office's note when it wrote one.
 */
export function decisionNotice(
  before: Shift | null | undefined,
  after: Shift | null | undefined,
): DecisionNotice | null {
  if (!isAwaitingDecision(before) || !after || after.id !== before.id) return null;
  if (after.status === 'approved') {
    return { kind: 'approved', message: 'La central aprobó tu salida.' };
  }
  if (after.status === 'rejected') {
    const note = after.rejectionNote?.trim();
    return {
      kind: 'rejected',
      message: note
        ? `La central no aprobó tu salida. Motivo: ${note}`
        : 'La central no aprobó tu salida.',
    };
  }
  return null;
}
