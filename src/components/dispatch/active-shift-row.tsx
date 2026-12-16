import type { ReactNode } from 'react';
import { StateChip } from '@/components/common/state-chip';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Order } from '@/domain/orders/order';
import type { Shift } from '@/domain/shifts/shift';
import { isCarrying } from '@/domain/shifts/readiness';
import { SHIFT_STATUS_LABELS } from '@/features/shifts/shift-messages';
import { loadLines } from '@/domain/shifts/load';
import { shortOrderId } from '@/features/orders/office-board';
import { ICON_STROKE } from '@/lib/icons';
import { OFFICE_STATUS_LABEL } from '@/features/orders/office-copy';

type ActiveShiftRowProps = {
  shift: Shift;
  /** The order the shift gave last, when it is still in progress. */
  currentOrder: Order | null;
  /** What the office may do with it (pause or resume, PLAN 5.3); absent when read-only. */
  control?: ReactNode;
};

/** A driver that is out: vehicle, balones carried and the order it has in hand, if any. */
export function ActiveShiftRow({ shift, currentOrder, control }: ActiveShiftRowProps) {
  const KindIcon = VEHICLE_KIND_ICONS[shift.vehicle.kind];
  const carried = loadLines(shift.approvedLoad ?? {}).reduce((sum, line) => sum + line.quantity, 0);
  const busy = isCarrying(shift.driverUid, currentOrder) ? currentOrder : null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <KindIcon aria-hidden="true" className="size-5 shrink-0" strokeWidth={ICON_STROKE} />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-semibold wrap-anywhere">{shift.driverName}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {shift.vehicle.name} · {carried} balones
        </p>
      </div>
      {/* Paused, it still finishes the order it carries (PLAN 5.3): both are said. */}
      {shift.status === 'paused' && (
        <StateChip state="paused">{SHIFT_STATUS_LABELS.paused}</StateChip>
      )}
      {busy ? (
        <StateChip state="busy">
          {shortOrderId(busy.id)} · {OFFICE_STATUS_LABEL[busy.status]}
        </StateChip>
      ) : (
        shift.status !== 'paused' && <StateChip state="free">Libre</StateChip>
      )}
      {control}
    </li>
  );
}
