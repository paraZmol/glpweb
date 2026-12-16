import { type FormEvent, useId, useState } from 'react';
import { FormStatus } from '@/components/account/form-parts';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextField } from '@/components/common/text-field';
import { MAX_ODOMETER_KM } from '@/domain/shifts/constants';
import type { Shift } from '@/domain/shifts/shift';
import { CARRYING_NOTICE, endShiftNotice } from '@/features/shifts/driver-shift-copy';
import { endShiftErrorOf, readEndOdometer } from '@/features/shifts/end-shift-form';
import { bringShiftBack } from '@/features/shifts/shift-actions';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { DriverPanel } from './driver-panel';
import { EndShiftNotice } from './end-shift-notice';
import { DRIVER_SECONDARY } from './shift-pause';

// The driver ambient asks 56 px fields with a 2 px ink contour (like the opening's odometer).
const ODOMETER_FIELD = [
  'sm:max-w-60',
  '[&_label]:mb-2 [&_label]:text-lg [&_label]:font-bold',
  '[&_input]:h-14 [&_input]:rounded-lg [&_input]:border-2 [&_input]:border-foreground',
  '[&_input]:bg-card [&_input]:font-heading [&_input]:text-2xl [&_input]:font-extrabold',
  '[&_input]:tabular-nums [&_p]:text-[0.9375rem]',
].join(' ');
const OFFLINE_TEXT = 'Sin conexión: para terminar la jornada necesitas internet.';

type EndShiftFormProps = {
  shift: Pick<Shift, 'id' | 'startOdometerKm'>;
  distributorId: string;
  distributorName: string;
  uid: string;
  /** An order is still with the driver (true), none (false), or not known yet (null). */
  isCarrying: boolean | null;
  onEnded: () => void;
};

/**
 * "Terminar jornada" (PLAN 5.5, avisos-pedidos §9.6): the arrival odometer, never below the
 * departure, and a confirmation; refused while an order is still with the driver. The shift then
 * waits for the owner's settlement and the driver sees its "cuadre".
 */
export function EndShiftForm(props: EndShiftFormProps) {
  const { shift, distributorId, distributorName, uid, isCarrying, onEnded } = props;
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [odometer, setOdometer] = useState('');
  const [errors, setErrors] = useState<{ field?: string; form?: string }>({});
  const [confirmKm, setConfirmKm] = useState<number | null>(null);
  const carryingId = useId();
  const startKm = shift.startOdometerKm.toLocaleString('es-PE');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const read = readEndOdometer(odometer, shift.startOdometerKm);
    if (!read.ok) return setErrors({ field: read.error });
    return setConfirmKm(read.km);
  };
  const confirm = (km: number) =>
    void run(async () => {
      try {
        await bringShiftBack(distributorId, shift.id, { uid, role: 'driver' }, km);
        onEnded();
      } catch (error) {
        setConfirmKm(null);
        setErrors(endShiftErrorOf(error));
      }
    });

  return (
    <DriverPanel label="Terminar jornada" className="max-w-2xl">
      <h2 className="mb-3 text-2xl font-extrabold">Terminar jornada.</h2>
      <EndShiftNotice notice={endShiftNotice(distributorName)} />
      <form
        noValidate
        onSubmit={submit}
        aria-label="Terminar jornada"
        className="flex flex-col gap-6"
      >
        <TextField
          label="Kilometraje de llegada"
          name="endOdometer"
          inputMode="numeric"
          autoComplete="off"
          maxLength={String(MAX_ODOMETER_KM).length}
          className={ODOMETER_FIELD}
          hint={`Los kilómetros que marca el tablero. Saliste con ${startKm} km.`}
          value={odometer}
          error={errors.field}
          disabled={confirmKm !== null}
          onChange={(event) => {
            setOdometer(event.target.value);
            setErrors({});
          }}
        />
        {isCarrying && (
          <InlineAlert tone="info">
            <span id={carryingId}>{CARRYING_NOTICE}</span>
          </InlineAlert>
        )}
        <FormStatus error={errors.form} isOnline={isOnline} offlineText={OFFLINE_TEXT} />
        {confirmKm === null ? (
          <Button
            type="submit"
            variant="ink"
            size="lg"
            className="h-14 w-full rounded-lg sm:w-auto sm:self-start"
            disabled={!isOnline || isCarrying !== false}
            aria-describedby={isCarrying ? carryingId : undefined}
          >
            Terminar jornada
          </Button>
        ) : (
          <ConfirmPanel
            title={`¿Terminas tu jornada con ${confirmKm.toLocaleString('es-PE')} km?`}
            actions={
              <>
                <Button
                  variant="line"
                  size="lg"
                  className={DRIVER_SECONDARY}
                  disabled={isRunning}
                  onClick={() => setConfirmKm(null)}
                >
                  Volver
                </Button>
                <Button
                  variant="ink"
                  size="lg"
                  className="h-14 rounded-lg"
                  loading={isRunning}
                  loadingLabel="Guardando…"
                  disabled={!isOnline}
                  onClick={() => confirm(confirmKm)}
                >
                  Sí, terminar
                </Button>
              </>
            }
          >
            <p className="mt-1">Ya no recibes pedidos. Tu jornada queda por liquidar.</p>
          </ConfirmPanel>
        )}
      </form>
    </DriverPanel>
  );
}
