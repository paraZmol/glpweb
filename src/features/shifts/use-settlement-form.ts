import { useState } from 'react';
import { prepareSettlement } from '../../domain/shifts/settlement';
import type { Shift } from '../../domain/shifts/shift';
import type { ShiftTally } from '../../domain/shifts/tally';
import type { FieldIssue } from '../../domain/tenancy/field-checks';
import {
  type CountKind,
  countOf,
  EMPTY_SETTLEMENT_DRAFT,
  readDraft,
  type SettlementDraft,
} from './settlement-draft';
import { type OdometerDraft, odometerDraftOf, readOdometers } from './settlement-odometer';
import { describeSettlementIssue } from './shift-messages';

/**
 * The state of the owner's settlement form (PLAN 5.5): the counts, the odometers prefilled with
 * what the driver declared, what is wrong and whether the one confirmation is open. `ask` checks
 * everything the domain can before the question; `fail` paints what a refused write said.
 */
export function useSettlementForm(shift: Shift, tally: ShiftTally, vehicleLastKm: number | null) {
  const [draft, setDraft] = useState<SettlementDraft>(EMPTY_SETTLEMENT_DRAFT);
  const [odometer, setOdometer] = useState(() => odometerDraftOf(shift));
  const [showsMissing, setShowsMissing] = useState(false);
  const [noteError, setNoteError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [isConfirming, setConfirming] = useState(false);
  const reading = readDraft(draft, tally);
  const count = countOf(draft, reading);
  const km = readOdometers(odometer, shift, vehicleLastKm);

  const edit = (change: Partial<SettlementDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setConfirming(false);
    setProblem(null);
  };
  const fail = (issues: readonly FieldIssue[]) => {
    const note = issues.find((issue) => issue.field === 'note');
    const other = issues.find((issue) => issue.field !== 'note');
    setNoteError(note ? describeSettlementIssue(note) : undefined);
    setProblem(other ? describeSettlementIssue(other, vehicleLastKm) : null);
    return note && !other ? 'note' : 'other';
  };
  /** Checks, then opens the question: 'note' when only the note is missing (it gets the focus). */
  const ask = (): 'ok' | 'note' | 'other' => {
    setShowsMissing(true);
    if (!reading.isComplete) {
      setProblem('Falta contar algo: revisa los campos marcados.');
      return 'other';
    }
    if (!km.isValid) {
      setProblem('Revisa el kilometraje marcado.');
      return 'other';
    }
    const prepared = prepareSettlement(count, tally);
    if (!prepared.ok) return fail(prepared.issues);
    setNoteError(undefined);
    setProblem(null);
    setConfirming(true);
    return 'ok';
  };

  return {
    draft,
    reading,
    count,
    odometer,
    km,
    showsMissing,
    noteError,
    problem,
    isConfirming,
    setCount: (productId: string) => (kind: CountKind, value: string) =>
      edit({ [kind]: { ...draft[kind], [productId]: value } }),
    setCash: (cash: string) => edit({ cash }),
    setNote: (note: string) => {
      setNoteError(undefined);
      edit({ note });
    },
    setOdometer: (change: Partial<OdometerDraft>) => {
      setOdometer((current) => ({ ...current, ...change }));
      edit({});
    },
    ask,
    fail,
    setProblem,
    setConfirming,
  };
}
