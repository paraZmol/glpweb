import { describe, expect, it } from 'vitest';
import { shift } from '../../domain/shifts/test-fixtures';
import { decisionNotice, isAwaitingDecision } from './shift-decision';

const waiting = shift({
  status: 'requested',
  approvedLoad: null,
  decidedBy: null,
  decidedAt: null,
});

describe('isAwaitingDecision (when the driver listens)', () => {
  it('is true only while the shift waits for the office', () => {
    expect(isAwaitingDecision(waiting)).toBe(true);
    for (const status of ['approved', 'paused', 'rejected', 'closed'] as const) {
      expect(isAwaitingDecision(shift({ status }))).toBe(false);
    }
    expect(isAwaitingDecision(null)).toBe(false);
    expect(isAwaitingDecision(undefined)).toBe(false);
  });
});

describe('decisionNotice (what the driver is told)', () => {
  it('announces the approval of a shift seen waiting', () => {
    expect(decisionNotice(waiting, shift({ status: 'approved' }))).toEqual({
      kind: 'approved',
      message: 'La central aprobó tu salida.',
    });
  });

  it('announces the rejection with the office note when there is one', () => {
    const note = decisionNotice(
      waiting,
      shift({ status: 'rejected', rejectionNote: ' Falta la moto ' }),
    );
    expect(note).toEqual({
      kind: 'rejected',
      message: 'La central no aprobó tu salida. Motivo: Falta la moto',
    });
    expect(
      decisionNotice(waiting, shift({ status: 'rejected', rejectionNote: null }))?.message,
    ).toBe('La central no aprobó tu salida.');
  });

  it('says nothing for a first sight, for the same state or for another shift', () => {
    expect(decisionNotice(undefined, shift({ status: 'approved' }))).toBeNull();
    expect(decisionNotice(null, shift({ status: 'approved' }))).toBeNull();
    expect(decisionNotice(waiting, waiting)).toBeNull();
    expect(decisionNotice(waiting, shift({ id: 'other', status: 'approved' }))).toBeNull();
    expect(decisionNotice(waiting, null)).toBeNull();
  });

  it('says nothing for changes of a shift that was not waiting', () => {
    expect(decisionNotice(shift({ status: 'approved' }), shift({ status: 'paused' }))).toBeNull();
    expect(decisionNotice(shift({ status: 'rejected' }), shift({ status: 'approved' }))).toBeNull();
  });
});
