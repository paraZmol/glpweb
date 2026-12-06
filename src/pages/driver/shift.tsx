import { toast } from 'sonner';
import { DriverPanel } from '@/components/driver/driver-panel';
import { ShiftCard } from '@/components/driver/shift-card';
import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/page-header';
import { RefreshLine } from '@/components/orders/refresh-line';
import { isShiftOpen } from '@/domain/shifts/status';
import { useAccount } from '@/features/account/account-context';
import { useCatalog } from '@/features/catalog/use-catalog';
import { useLatestShift } from '@/features/shifts/use-shifts';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';
import { announceShiftDecision } from './announce-shift-decision';
import { OpenFlow } from './open-flow';
import { DriverReadOnlyNotice } from './read-only-notice';

function ShiftSkeleton() {
  return (
    <LoadingRegion label="Cargando tu jornada" className="flex flex-col gap-6">
      <Bone className="h-10 w-3/4 max-w-sm" />
      <Bone className="h-72 max-w-2xl rounded-lg" />
    </LoadingRegion>
  );
}

/**
 * `/reparto/jornada` (PLAN 5.1–5.2, minimum brought forward): the driver asks to go out, waits
 * for the office to count and approve, reads why it was refused, or sees the load it took. The
 * office decides on its own screen; here the answer arrives by itself while the tab is visible
 * (a notice and a short vibration), with "Actualizar" as the backup.
 */
export function DriverShiftPage() {
  usePageTitle('Jornada');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const d = current.status === 'ready' ? current.distributor.id : null;
  const shiftResource = useLatestShift(d, session.uid, announceShiftDecision);
  const { data: shift, seenAt } = useLastSeen(shiftResource, d);
  const catalog = useCatalog(d);
  const products = catalog.status === 'ready' ? catalog.data : null;
  if (current.status !== 'ready') return <ShiftSkeleton />;

  const isOpen = shift ? isShiftOpen(shift.status) : false;
  const canOpen = current.isWritable && shift !== undefined && !isOpen;
  const reload = () => {
    shiftResource.reload();
    catalog.reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tu jornada."
        lead={`Pides la salida a ${current.distributor.name}; la central cuenta tu carga y la aprueba.`}
      />
      {!current.isWritable && <DriverReadOnlyNotice distributor={current.distributor} />}
      {shiftResource.status === 'error' && shift === undefined ? (
        <ErrorState
          title="No pudimos cargar tu jornada."
          description="Revisa la señal y vuelve a intentar."
          onRetry={shiftResource.reload}
          error={shiftResource.error}
          className="max-w-2xl rounded-lg"
        />
      ) : shift === undefined ? (
        <ShiftSkeleton />
      ) : (
        <>
          {shift && (
            <ShiftCard
              shift={shift}
              products={products}
              action={
                shift.status === 'approved' ? (
                  <ButtonLink to={ROUTES.driverHome} variant="ink" size="lg" className="rounded-lg">
                    Ver pedidos
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
          {shift && isOpen && (
            <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={reload} />
          )}
          {canOpen && (
            <DriverPanel label="Abrir jornada" className="max-w-2xl">
              <h2 className="mb-5 text-2xl font-extrabold">
                {shift?.status === 'rejected' ? 'Pide otra salida.' : 'Abre tu jornada.'}
              </h2>
              <OpenFlow
                distributorId={current.distributor.id}
                driverUid={session.uid}
                catalog={catalog}
                onOpened={() => {
                  toast.success('Pedimos tu salida. La central la revisa.');
                  reload();
                }}
              />
            </DriverPanel>
          )}
        </>
      )}
    </div>
  );
}
