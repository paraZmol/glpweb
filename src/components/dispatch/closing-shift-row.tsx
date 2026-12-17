import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClassName } from '@/components/common/button';
import { VEHICLE_KIND_ICONS } from '@/components/vehicles/vehicle-kind';
import type { Shift } from '@/domain/shifts/shift';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { SETTLED_BY_OWNER } from '@/features/shifts/settlement-copy';
import { formatTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { officeShiftPath } from '@/lib/routes';

type ClosingShiftRowProps = {
  shift: Shift;
  /** Only the owner settles (user 2026-12-15): the dispatcher sees it waits, with no way in. */
  isOwner: boolean;
};

/**
 * A driver that came back and waits to be settled ("por liquidar", PLAN 5.5). Its column already
 * says so: the row tells when it came back, and the owner's way in is the filled brand button.
 */
export function ClosingShiftRow({ shift, isOwner }: ClosingShiftRowProps) {
  const KindIcon = VEHICLE_KIND_ICONS[shift.vehicle.kind];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <KindIcon aria-hidden="true" className="size-5 shrink-0" strokeWidth={ICON_STROKE} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-semibold wrap-anywhere">{shift.driverName}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {shift.vehicle.name}
          {shift.endedAt && ` · volvió a las ${formatTime(shift.endedAt, DEFAULT_TIMEZONE)}`}
        </p>
      </div>
      {isOwner ? (
        <Link
          to={officeShiftPath(shift.id)}
          className={buttonClassName({ variant: 'primary', size: 'sm' })}
          aria-label={`Liquidar la jornada de ${shift.driverName}`}
        >
          Liquidar
          <ChevronRight aria-hidden="true" strokeWidth={ICON_STROKE} />
        </Link>
      ) : (
        <p className="basis-full pl-9 text-sm text-muted-foreground">{SETTLED_BY_OWNER}</p>
      )}
    </li>
  );
}
