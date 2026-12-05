import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { StateChip } from '@/components/common/state-chip';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Product } from '@/domain/catalog/product';
import type { Shift } from '@/domain/shifts/shift';
import { tidyLoad } from '@/domain/shifts/load';
import type { PlantStock } from '@/domain/stock/plant-stock';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { approvalLines } from '@/features/shifts/approval-stock';
import { approveShift, type ShiftActor } from '@/features/shifts/shift-actions';
import { describeShiftError } from '@/features/shifts/shift-messages';
import { VEHICLE_KIND_LABELS } from '@/features/vehicles/vehicle-messages';
import { formatTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { RejectShift } from './reject-shift';
import { ShiftLoadEditor } from './shift-load-editor';

type ShiftRequestCardProps = {
  distributorId: string;
  shift: Shift;
  actor: ShiftActor;
  products: readonly Product[];
  stock: readonly PlantStock[];
  /** False when the distributor is read-only: the request is shown, nobody decides it. */
  canDecide: boolean;
  /** After the attempt, whatever came of it: the list is read again. `problem` is why it failed. */
  onDecided: (problem?: string) => void;
};

/** A departure that waits for the central: who, with what vehicle and what load, and the answer. */
export function ShiftRequestCard(props: ShiftRequestCardProps) {
  const { distributorId, shift, actor, products, stock, canDecide, onDecided } = props;
  const [counted, setCounted] = useState<Record<string, number>>({ ...shift.declaredLoad });
  const [isRejecting, setRejecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const lines = approvalLines(counted, products, stock);
  const load = tidyLoad(counted);
  const isShort = lines.some((line) => line.isShort);
  const isEmpty = Object.keys(load).length === 0;
  const KindIcon = VEHICLE_KIND_ICONS[shift.vehicle.kind];

  const approve = () =>
    void run(async () => {
      setProblem(null);
      try {
        await approveShift(distributorId, shift.id, actor, load);
        toast.success(`Aprobaste la salida de ${shift.driverName}.`);
        onDecided();
      } catch (error) {
        const message = describeShiftError(error);
        setProblem(message);
        onDecided(message);
      }
    });

  return (
    <article className="flex flex-col gap-4 rounded-lg bg-card p-5 shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <KindIcon aria-hidden="true" className="size-6" strokeWidth={ICON_STROKE} />
          <div>
            <h3 className="font-heading text-lg font-bold wrap-anywhere">{shift.driverName}</h3>
            <p className="text-sm text-muted-foreground">
              {VEHICLE_KIND_LABELS[shift.vehicle.kind]} · {shift.vehicle.name}
              {shift.vehicle.plate && ` · ${shift.vehicle.plate}`}
            </p>
          </div>
        </div>
        <StateChip state="paused">Espera aprobación</StateChip>
      </header>
      <p className="text-sm text-muted-foreground tabular-nums">
        Pidió salir a las {formatTime(shift.createdAt, DEFAULT_TIMEZONE)} · caben{' '}
        {shift.vehicle.capacityCylinders} balones · {shift.startOdometerKm.toLocaleString('en-US')}{' '}
        km
        {shift.helper && ` · con ${shift.helper.name} de ayudante`}
      </p>
      <ShiftLoadEditor
        lines={lines}
        declared={shift.declaredLoad}
        onChange={(productId, quantity) => setCounted((c) => ({ ...c, [productId]: quantity }))}
        isEnabled={canDecide && !isRunning}
      />
      {isShort && (
        <InlineAlert tone="error">
          La planta no tiene llenos suficientes para esta carga. Baja las cantidades o ajusta el
          stock de planta.
        </InlineAlert>
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {canDecide &&
        (isRejecting ? (
          <RejectShift
            distributorId={distributorId}
            shift={shift}
            actor={actor}
            onBack={() => setRejecting(false)}
            onDone={onDecided}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button
              loading={isRunning}
              loadingLabel="Aprobando…"
              disabled={isShort || isEmpty || !isOnline}
              onClick={approve}
            >
              Aprobar salida
            </Button>
            <Button variant="line" disabled={isRunning} onClick={() => setRejecting(true)}>
              Rechazar
            </Button>
          </div>
        ))}
    </article>
  );
}
