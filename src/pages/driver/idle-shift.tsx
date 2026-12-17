import { ClipboardCheck, Clock } from 'lucide-react';
import { ButtonLink } from '@/components/common/button';
import { EmptyState } from '@/components/common/state-views';
import { CallCentral } from '@/components/driver/call-central';
import { DriverPanel } from '@/components/driver/driver-panel';
import { RefreshLine } from '@/components/orders/refresh-line';
import type { Shift } from '@/domain/shifts/shift';
import type { Distributor } from '@/domain/tenancy/types';
import { ROUTES } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';

type IdleShiftProps = {
  /** The driver's latest shift, not out; null when it never opened one. */
  shift: Shift | null;
  distributor: Distributor;
  isWritable: boolean;
  seenAt: Date | null;
  onReload: () => void;
};

const NO_SHIFT = {
  title: 'Todavía no abriste tu jornada.',
  text: 'Para tomar pedidos, declara tu vehículo y tu carga. La central la aprueba y empiezas.',
  link: 'Abrir jornada',
};

/** What the home says when the driver is not out: why, and the one way forward. */
function idleCopy(shift: Shift | null, isWritable: boolean) {
  switch (shift?.status) {
    case 'requested':
      return {
        title: 'Tu jornada espera aprobación.',
        text: 'Cuando la central la apruebe, aquí ves los pedidos por tomar; te avisamos al instante, sin que toques nada.',
        link: 'Ver mi jornada',
      };
    case 'closing':
      return {
        title: 'Tu jornada espera la liquidación.',
        text: 'Ya terminaste tu reparto. En tu jornada ves tu cuadre: lo que entregas al volver.',
        link: 'Ver mi cuadre',
      };
    case 'closed':
      return {
        title: 'Tu última jornada ya se liquidó.',
        text: 'En tu jornada ves cómo quedó. Para salir otra vez, abre una jornada nueva.',
        link: isWritable ? NO_SHIFT.link : 'Ver mi jornada',
      };
    case 'rejected':
      return {
        title: 'La central no aprobó tu salida.',
        text: shift.rejectionNote ? `Motivo: ${shift.rejectionNote}` : 'Revisa tu jornada.',
        link: isWritable ? NO_SHIFT.link : null,
      };
    default:
      return { ...NO_SHIFT, link: isWritable ? NO_SHIFT.link : null };
  }
}

/**
 * The home of a driver with no shift out (PLAN 4.5, 5.5): never opened, waiting for approval,
 * rejected, back and waiting for the settlement, or settled.
 */
export function IdleShift({ shift, distributor, isWritable, seenAt, onReload }: IdleShiftProps) {
  const isOnline = useOnlineStatus();
  const copy = idleCopy(shift, isWritable);
  return (
    <DriverPanel label="Jornada" className="max-w-2xl">
      <EmptyState
        symbol={<Clock aria-hidden="true" className="size-12" />}
        title={copy.title}
        description={copy.text}
        action={
          <div className="flex flex-col items-start gap-3">
            {copy.link && (
              <ButtonLink
                to={ROUTES.driverShift}
                variant="ink"
                size="lg"
                className="h-14 rounded-lg"
              >
                <ClipboardCheck aria-hidden="true" />
                {copy.link}
              </ButtonLink>
            )}
            <CallCentral phone={distributor.contactPhone} className="w-full sm:w-auto" />
            {shift?.status === 'requested' && (
              <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={onReload} />
            )}
          </div>
        }
      />
    </DriverPanel>
  );
}
