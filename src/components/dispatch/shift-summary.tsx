import { Panel } from '@/components/layout/page-header';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Shift } from '@/domain/shifts/shift';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { VEHICLE_KIND_LABELS } from '@/features/vehicles/vehicle-messages';
import { formatDayTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { ShiftStatusChip } from './shift-status-chip';

const km = (value: number) => `${value.toLocaleString('es-PE')} km`;

/**
 * Who went out, with what and how far (PLAN 5.5), for the owner and the dispatcher alike: no
 * money here (glp-domain §6.14). The arrival odometer is the one the driver wrote when it came
 * back.
 */
export function ShiftSummary({ shift }: { shift: Shift }) {
  const KindIcon = VEHICLE_KIND_ICONS[shift.vehicle.kind];
  const facts: [string, string][] = [
    [
      'Vehículo',
      `${VEHICLE_KIND_LABELS[shift.vehicle.kind]} · ${shift.vehicle.name}${shift.vehicle.plate ? ` · ${shift.vehicle.plate}` : ''}`,
    ],
    ['Pidió salir', formatDayTime(shift.createdAt, DEFAULT_TIMEZONE)],
    ['Kilometraje de salida', km(shift.startOdometerKm)],
  ];
  if (shift.helper) facts.push(['Ayudante', shift.helper.name]);
  if (shift.endedAt) facts.push(['Volvió', formatDayTime(shift.endedAt, DEFAULT_TIMEZONE)]);
  if (shift.endOdometerKm !== null) {
    const run = shift.endOdometerKm - shift.startOdometerKm;
    facts.push(['Kilometraje de llegada', `${km(shift.endOdometerKm)} · recorrió ${km(run)}`]);
  }
  return (
    <Panel dense>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-muted">
            <KindIcon aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
          </span>
          <div className="min-w-0">
            <h2 className="font-heading text-xl font-bold wrap-anywhere">{shift.driverName}</h2>
            <p className="text-sm text-muted-foreground">Quien repartió</p>
          </div>
        </div>
        <ShiftStatusChip status={shift.status} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 lg:grid-cols-3 lg:gap-x-8">
        {facts.map(([term, value]) => (
          <div key={term} className="flex flex-col gap-0.5 border-t py-2.5">
            <dt className="text-sm font-semibold text-muted-foreground">{term}</dt>
            <dd className="min-w-0 font-semibold wrap-anywhere tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
