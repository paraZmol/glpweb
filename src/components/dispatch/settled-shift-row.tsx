import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClassName } from '@/components/common/button';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Shift } from '@/domain/shifts/shift';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { formatKm } from '@/features/shifts/shift-messages';
import { formatDayTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { officeShiftPath } from '@/lib/routes';

type SettledShiftRowProps = {
  shift: Shift;
  /** The owner opens the settlement; the dispatcher, the shift without its money. */
  isOwner: boolean;
};

/**
 * A settled shift ("Liquidadas", PLAN §11 2026-12-16): when it came back first, then who, with
 * what vehicle and how far it went. No money here, for anybody (glp-domain §6.14). The whole row
 * opens it: the link's area stretches over the row, its name stays the visible words.
 */
export function SettledShiftRow({ shift, isOwner }: SettledShiftRowProps) {
  const KindIcon = VEHICLE_KIND_ICONS[shift.vehicle.kind];
  const runKm = shift.endOdometerKm === null ? null : shift.endOdometerKm - shift.startOdometerKm;
  const facts = [shift.vehicle.name, runKm !== null && `recorrió ${formatKm(runKm)}`].filter(
    Boolean,
  );
  return (
    <li className="relative -mx-2 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 rounded-md px-2 py-3 hover:bg-muted">
      <KindIcon aria-hidden="true" className="size-5 shrink-0" strokeWidth={ICON_STROKE} />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-semibold tabular-nums">
          {shift.endedAt ? formatDayTime(shift.endedAt, DEFAULT_TIMEZONE) : 'Sin fecha de vuelta'}
        </p>
        <p className="text-sm text-muted-foreground tabular-nums">
          <span className="font-semibold wrap-anywhere text-foreground">{shift.driverName}</span>
          {facts.map((fact) => ` · ${fact}`).join('')}
        </p>
      </div>
      <Link
        to={officeShiftPath(shift.id)}
        className={buttonClassName({
          variant: 'line',
          size: 'sm',
          className: 'static after:absolute after:inset-0 after:rounded-md',
        })}
        // The visible words first, as the accessible name must start with them.
        aria-label={`${isOwner ? 'Ver liquidación' : 'Ver jornada'} de ${shift.driverName}`}
      >
        {isOwner ? 'Ver liquidación' : 'Ver jornada'}
        <ChevronRight aria-hidden="true" strokeWidth={ICON_STROKE} />
      </Link>
    </li>
  );
}
