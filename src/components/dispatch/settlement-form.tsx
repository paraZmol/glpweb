import { useState } from 'react';
import { toast } from 'sonner';
import { InlineAlert } from '@/components/common/inline-alert';
import { Panel } from '@/components/layout/page-header';
import type { Product } from '@/domain/catalog/product';
import { prepareSettlement } from '@/domain/shifts/settlement';
import type { Shift } from '@/domain/shifts/shift';
import type { ShiftTally } from '@/domain/shifts/tally';
import { InvalidInputError } from '@/domain/tenancy/errors';
import { settleShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { settlementReaders } from '@/features/shifts/settlement-copy';
import {
  type CountKind,
  countOf,
  EMPTY_SETTLEMENT_DRAFT,
  readDraft,
  returnsOf,
} from '@/features/shifts/settlement-draft';
import { describeSettlementIssue, describeShiftError } from '@/features/shifts/shift-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { SettlementCash } from './settlement-cash';
import { SettlementProducts } from './settlement-product-row';
import { SettlementSubmit } from './settlement-submit';

type SettlementFormProps = {
  distributorId: string;
  shift: Shift;
  tally: ShiftTally;
  actor: ShiftActor;
  products: readonly Product[];
  currency: string;
  /** False when the distributor is read-only: the counts show, nothing is sent. */
  canSettle: boolean;
  onSettled: () => void;
};

/**
 * The owner's settlement of a shift that came back (PLAN 5.5, docs/legal/avisos-pedidos.md §9.7):
 * full cylinders and empties counted by product and the cash received, each beside what was
 * expected; any difference asks for a note; one confirmation closes the shift.
 */
export function SettlementForm(props: SettlementFormProps) {
  const { shift, tally, products, currency, canSettle } = props;
  const [draft, setDraft] = useState(EMPTY_SETTLEMENT_DRAFT);
  const [showsMissing, setShowsMissing] = useState(false);
  const [noteError, setNoteError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [isConfirming, setConfirming] = useState(false);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const reading = readDraft(draft, tally);
  const count = countOf(draft, reading);

  const edit = (change: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setConfirming(false);
    setProblem(null);
  };
  const setCount = (productId: string) => (kind: CountKind, value: string) =>
    edit({ [kind]: { ...draft[kind], [productId]: value } });

  const fail = (issues: InvalidInputError['issues']) => {
    const note = issues.find((issue) => issue.field === 'note');
    const other = issues.find((issue) => issue.field !== 'note');
    setNoteError(note ? describeSettlementIssue(note) : undefined);
    setProblem(other ? describeSettlementIssue(other) : null);
  };
  const ask = () => {
    setShowsMissing(true);
    if (!reading.isComplete) return setProblem('Falta contar algo: revisa los campos marcados.');
    const prepared = prepareSettlement(count, tally);
    if (!prepared.ok) return fail(prepared.issues);
    setNoteError(undefined);
    setProblem(null);
    return setConfirming(true);
  };
  const confirm = () =>
    void run(async () => {
      try {
        await settleShift(props.distributorId, shift.id, props.actor, count);
        toast.success(`Liquidaste la jornada de ${shift.driverName}.`);
        props.onSettled();
      } catch (error) {
        setConfirming(false);
        if (error instanceof InvalidInputError) fail(error.issues);
        else setProblem(describeShiftError(error));
      }
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="flex flex-col gap-4">
        <InlineAlert tone="info">{settlementReaders(shift.driverName)}</InlineAlert>
        <SettlementProducts
          lines={reading.lines}
          products={products}
          draft={draft}
          onChange={setCount}
          showsMissing={showsMissing}
          disabled={!canSettle || isRunning}
        />
      </div>
      <Panel dense className="flex flex-col gap-6 lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)]">
        <SettlementCash
          tally={tally}
          currency={currency}
          value={draft.cash}
          onChange={(cash) => edit({ cash })}
          cashCents={reading.cashCents}
          mismatchCents={reading.cashMismatchCents}
          showsMissing={showsMissing}
          disabled={!canSettle || isRunning}
        />
        {canSettle && (
          <SettlementSubmit
            driverName={shift.driverName}
            hasMismatch={reading.hasMismatch}
            note={draft.note}
            onNote={(note) => {
              setNoteError(undefined);
              edit({ note });
            }}
            noteError={noteError}
            problem={problem}
            returns={returnsOf(reading)}
            isConfirming={isConfirming}
            isRunning={isRunning}
            isOnline={isOnline}
            onAsk={ask}
            onBack={() => setConfirming(false)}
            onConfirm={confirm}
          />
        )}
      </Panel>
    </div>
  );
}
