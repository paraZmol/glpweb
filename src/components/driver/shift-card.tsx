import { CircleCheck, Clock, Pause, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Product } from '@/domain/catalog/product';
import type { Shift } from '@/domain/shifts/shift';
import { loadLines } from '@/domain/shifts/load';
import { SHIFT_STATUS_LABELS } from '@/features/shifts/shift-messages';
import { ICON_STROKE } from '@/lib/icons';
import { DriverPanel } from './driver-panel';
import { InkTag } from './ink-tag';
import { LoadList } from './load-list';

const HEADLINES: Record<Shift['status'], string> = {
  requested: 'Esperando que la central apruebe tu salida.',
  approved: 'Tu jornada está aprobada. Ya puedes tomar pedidos.',
  rejected: 'La central no aprobó tu salida.',
  paused: 'Tu jornada está en pausa.',
  closing: 'Tu jornada espera la liquidación del titular.',
  closed: 'Tu jornada terminó.',
};

const ICONS = {
  requested: Clock,
  approved: CircleCheck,
  rejected: XCircle,
  paused: Pause,
  closing: Clock,
  closed: CircleCheck,
} as const;

const sameLoad = (a: Shift['declaredLoad'], b: Shift['declaredLoad']) =>
  JSON.stringify(loadLines(a)) === JSON.stringify(loadLines(b));

/**
 * Where the shift stands, for the driver: waiting, approved with the cylinders the office
 * counted, or rejected with the reason (PLAN 5.1–5.2).
 */
export function ShiftCard({
  shift,
  products,
  action,
}: {
  shift: Shift;
  products: readonly Product[] | null;
  /** What the driver can do next from here: a link or a button. */
  action?: ReactNode;
}) {
  const Icon = ICONS[shift.status];
  // Out, paused, back or settled: the load is the one the office counted.
  const isApproved = shift.approvedLoad !== null;
  const load = isApproved && shift.approvedLoad ? shift.approvedLoad : shift.declaredLoad;
  const changed =
    isApproved && shift.approvedLoad && !sameLoad(shift.approvedLoad, shift.declaredLoad);
  return (
    <DriverPanel label="Tu jornada" className="flex max-w-2xl flex-col gap-5">
      <InkTag className="self-start">{SHIFT_STATUS_LABELS[shift.status]}</InkTag>
      <h2 className="flex items-start gap-3 text-2xl font-extrabold text-balance">
        <Icon aria-hidden="true" className="mt-1 size-7 shrink-0" strokeWidth={ICON_STROKE} />
        {HEADLINES[shift.status]}
      </h2>
      {shift.status === 'rejected' && shift.rejectionNote && (
        <p className="rounded-lg bg-muted p-4 text-lg font-semibold wrap-anywhere">
          <span className="block text-sm font-bold text-muted-foreground">Motivo</span>
          {shift.rejectionNote}
        </p>
      )}
      <p className="text-lg">
        <span className="font-bold">{shift.vehicle.name}</span>
        {shift.vehicle.plate && <span className="tabular-nums"> · {shift.vehicle.plate}</span>}
        {shift.helper && <span> · con {shift.helper.name}</span>}
        <span className="block text-muted-foreground">
          Salida con{' '}
          <span className="tabular-nums">{shift.startOdometerKm.toLocaleString('es-PE')}</span> km
          {shift.endOdometerKm !== null && (
            <>
              {' · llegada con '}
              <span className="tabular-nums">{shift.endOdometerKm.toLocaleString('es-PE')}</span> km
            </>
          )}
        </span>
      </p>
      <div>
        <h3 className="mb-2 text-lg font-bold">
          {isApproved ? 'Carga aprobada' : 'Carga que declaraste'}
        </h3>
        <LoadList load={load} products={products} label="Carga de la jornada" />
        {changed && (
          <p className="mt-3 text-[0.9375rem] font-semibold text-muted-foreground">
            La central contó otras cantidades que las que declaraste.
          </p>
        )}
      </div>
      {action}
    </DriverPanel>
  );
}
