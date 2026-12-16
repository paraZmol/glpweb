import { toast } from 'sonner';
import { DriverPanel } from '@/components/driver/driver-panel';
import { ShiftCard } from '@/components/driver/shift-card';
import { ShiftPause } from '@/components/driver/shift-pause';
import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/page-header';
import { RefreshLine } from '@/components/orders/refresh-line';
import { isShiftOpen, isShiftOut } from '@/domain/shifts/status';
import { useAccount } from '@/features/account/account-context';
import { useCatalog } from '@/features/catalog/use-catalog';
import { shiftPageLead } from '@/features/shifts/driver-shift-copy';
import { useLiveOwnShift } from '@/features/shifts/use-live-shifts';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';
import { announceShiftDecision } from './announce-shift-decision';
import { OpenFlow } from './open-flow';
import { DriverReadOnlyNotice } from './read-only-notice';
import { PastSettlements, SettledShift } from './settlements';
import { EndShiftSection, TallySection } from './shift-end';

function ShiftSkeleton() {
  return (
    <LoadingRegion label="Cargando tu jornada" className="flex flex-col gap-6">
      <Bone className="h-10 w-3/4 max-w-sm" />
      <Bone className="h-72 max-w-2xl rounded-lg" />
    </LoadingRegion>
  );
}

/**
 * `/reparto/jornada` (PLAN 5.1–5.5): the driver asks to go out and waits for the office (the
 * answer arrives by itself while the tab is visible, "Actualizar" as the backup), reads why it
 * was refused, sees the load it took; out, pauses, resumes and ends the shift with the arrival
 * odometer; back, reads its "cuadre"; settled, reads the owner's settlement, and the earlier ones.
 */
export function DriverShiftPage() {
  usePageTitle('Jornada');
  const { current, session } = useAccount();
  const isOnline = useOnlineStatus();
  const d = current.status === 'ready' ? current.distributor.id : null;
  const shiftResource = useLiveOwnShift(d, session.uid, announceShiftDecision);
  const { data: shift, seenAt } = useLastSeen(shiftResource, d);
  const catalog = useCatalog(d);
  const products = catalog.status === 'ready' ? catalog.data : null;
  if (current.status !== 'ready') return <ShiftSkeleton />;

  const { distributor, isWritable } = current;
  const isOpen = shift ? isShiftOpen(shift.status) : false;
  const isOut = shift ? isShiftOut(shift.status) : false;
  const canOpen = isWritable && shift !== undefined && !isOpen;
  const reload = () => {
    shiftResource.reload();
    catalog.reload();
  };
  const pause = shift && isOut && (
    <ShiftPause
      shift={shift}
      distributorId={distributor.id}
      uid={session.uid}
      isWritable={isWritable}
      onChanged={shiftResource.reload}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tu jornada."
        // Until the shift is known the line keeps its room, so the page does not jump.
        lead={
          shift === undefined ? '\u00a0' : shiftPageLead(shift?.status ?? null, distributor.name)
        }
      />
      {!isWritable && <DriverReadOnlyNotice distributor={distributor} />}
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
          {pause}
          {shift && isOpen && (
            <RefreshLine seenAt={seenAt} isOffline={!isOnline} onReload={reload} />
          )}
          {shift && isOut && isWritable && (
            <EndShiftSection
              shift={shift}
              distributor={distributor}
              uid={session.uid}
              onEnded={() => {
                toast.success('Terminaste tu jornada. Este es tu cuadre.');
                shiftResource.reload();
              }}
            />
          )}
          {shift?.status === 'closing' && (
            <TallySection shift={shift} distributor={distributor} products={products} />
          )}
          {shift?.status === 'closed' && (
            <SettledShift shift={shift} distributor={distributor} products={products} />
          )}
          {canOpen && (
            <DriverPanel label="Abrir jornada" className="max-w-2xl">
              <h2 className="mb-5 text-2xl font-extrabold">
                {shift?.status === 'rejected' ? 'Pide otra salida.' : 'Abre tu jornada.'}
              </h2>
              <OpenFlow
                distributorId={distributor.id}
                driverUid={session.uid}
                catalog={catalog}
                onOpened={() => {
                  toast.success('Pedimos tu salida. La central la revisa.');
                  reload();
                }}
              />
            </DriverPanel>
          )}
          {shift && (
            <PastSettlements
              uid={session.uid}
              distributor={distributor}
              products={products}
              exceptShiftId={shift.status === 'closed' ? shift.id : null}
            />
          )}
        </>
      )}
    </div>
  );
}
