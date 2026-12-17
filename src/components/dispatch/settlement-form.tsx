import { toast } from 'sonner';
import { InlineAlert } from '@/components/common/inline-alert';
import { Panel } from '@/components/layout/page-header';
import type { Product } from '@/domain/catalog/product';
import type { Shift } from '@/domain/shifts/shift';
import type { ShiftTally } from '@/domain/shifts/tally';
import { InvalidInputError } from '@/domain/tenancy/errors';
import { settleShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { differencesSummary, settlementReaders } from '@/features/shifts/settlement-copy';
import { returnsOf } from '@/features/shifts/settlement-draft';
import { describeShiftError } from '@/features/shifts/shift-messages';
import { useSettlementForm } from '@/features/shifts/use-settlement-form';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { SettlementCash } from './settlement-cash';
import { SettlementOdometer } from './settlement-odometer';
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
  /** The vehicle's last settled arrival (null: none, or unknown); a corrected departure is not below. */
  vehicleLastKm: number | null;
  onSettled: () => void;
};

/**
 * The owner's settlement of a shift that came back (PLAN 5.5, docs/legal/avisos-pedidos.md §9.7):
 * full cylinders and empties counted by product, then the cash received, each beside what was
 * expected; last, folded, the odometers prefilled with what the driver declared, corrected only
 * if wrong; any difference asks for a note; one confirmation, with the differences, closes it.
 * Reading order is the same on a phone and on a desktop: balones, efectivo, kilometraje.
 */
export function SettlementForm(props: SettlementFormProps) {
  const { shift, tally, products, currency, canSettle } = props;
  const form = useSettlementForm(shift, tally, props.vehicleLastKm);
  const { reading, km } = form;
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const confirm = () =>
    void run(async () => {
      try {
        const settled = { count: form.count, ...km.changes };
        await settleShift(props.distributorId, shift.id, props.actor, settled);
        toast.success(`Liquidaste la jornada de ${shift.driverName}.`);
        props.onSettled();
      } catch (error) {
        form.setConfirming(false);
        if (error instanceof InvalidInputError) form.fail(error.issues);
        else form.setProblem(describeShiftError(error));
      }
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="flex flex-col gap-4">
        <InlineAlert tone="info">{settlementReaders(shift.driverName)}</InlineAlert>
        <SettlementProducts
          lines={reading.lines}
          products={products}
          draft={form.draft}
          onChange={form.setCount}
          showsMissing={form.showsMissing}
          disabled={!canSettle || isRunning}
        />
      </div>
      <Panel
        dense
        className="flex flex-col gap-6 lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)] lg:max-h-[calc(100dvh-var(--top-inset)-3rem)] lg:overflow-y-auto"
      >
        <SettlementCash
          tally={tally}
          currency={currency}
          value={form.draft.cash}
          onChange={form.setCash}
          cashCents={reading.cashCents}
          mismatchCents={reading.cashMismatchCents}
          showsMissing={form.showsMissing}
          disabled={!canSettle || isRunning}
        />
        <SettlementOdometer
          draft={form.odometer}
          reading={km}
          declared={{ startKm: shift.startOdometerKm, endKm: shift.endOdometerKm }}
          onChange={form.setOdometer}
          disabled={!canSettle || isRunning}
        />
        {canSettle && (
          <SettlementSubmit
            hasMismatch={reading.hasMismatch}
            note={form.draft.note}
            onNote={form.setNote}
            noteError={form.noteError}
            problem={form.problem}
            differences={differencesSummary(reading, currency)}
            returns={returnsOf(reading)}
            corrected={km.isStartChanged || km.isEndChanged ? km : null}
            isConfirming={form.isConfirming}
            isRunning={isRunning}
            isOnline={isOnline}
            onAsk={form.ask}
            onBack={() => form.setConfirming(false)}
            onConfirm={confirm}
          />
        )}
      </Panel>
    </div>
  );
}
