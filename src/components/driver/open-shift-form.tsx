import { type FormEvent, useRef, useState } from 'react';
import { FormStatus } from '@/components/account/form-parts';
import { Button } from '@/components/common/button';
import { TextField } from '@/components/common/text-field';
import type { Product } from '@/domain/catalog/product';
import type { Helper } from '@/domain/staff/helper';
import type { Vehicle } from '@/domain/vehicles/vehicle';
import { MAX_ODOMETER_KM } from '@/domain/shifts/constants';
import { openShift } from '@/features/shifts/shift-actions';
import { formatKm } from '@/features/shifts/shift-messages';
import { useVehicleOdometer } from '@/features/shifts/use-shifts';
import {
  emptyShiftForm,
  readShiftForm,
  type ShiftForm,
  type ShiftFormErrors,
  type ShiftFormField,
  shiftFormErrorsOf,
} from '@/features/shifts/shift-form';
import { useAsyncAction } from '@/lib/use-async-action';
import { useFocusFirstInvalid } from '@/lib/use-focus-first-invalid';
import { useOnlineStatus } from '@/lib/use-online-status';
import { HelperChoice } from './helper-choice';
import { LoadFields } from './load-fields';
import { VehicleChoice } from './vehicle-choice';

// The driver ambient asks 56 px fields with a 2 px ink contour, like the load boxes above.
const ODOMETER_FIELD = [
  'max-w-60',
  '[&_label]:mb-2 [&_label]:text-lg [&_label]:font-bold',
  '[&_input]:h-14 [&_input]:rounded-lg [&_input]:border-2 [&_input]:border-foreground',
  '[&_input]:bg-card [&_input]:font-heading [&_input]:text-2xl [&_input]:font-extrabold',
  '[&_input]:tabular-nums [&_p]:text-[0.9375rem]',
].join(' ');
const OFFLINE_TEXT = 'Sin conexión: para pedir la salida necesitas internet.';

type OpenShiftFormProps = {
  distributorId: string;
  driverUid: string;
  /** What the distributor has: only what is in use goes into the choices. */
  vehicles: readonly Vehicle[];
  helpers: readonly Helper[];
  products: readonly Product[];
  onOpened: () => void;
};

/**
 * Asks the office to let the driver out (PLAN 5.1): vehicle, helper (truck only), the full
 * cylinders taken from the plant and the odometer. The office counts and approves.
 */
export function OpenShiftForm({
  distributorId,
  driverUid,
  vehicles,
  helpers,
  products,
  onOpened,
}: OpenShiftFormProps) {
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<ShiftForm>(emptyShiftForm);
  const [errors, setErrors] = useState<ShiftFormErrors>({});
  useFocusFirstInvalid(formRef, errors);
  const vehicle = vehicles.find((candidate) => candidate.id === form.vehicleId) ?? null;
  const takesHelper = vehicle?.kind === 'truck' && helpers.length > 0;
  // The vehicle's last settled arrival: the departure cannot be lower (avisos-pedidos §9.6).
  const odometer = useVehicleOdometer(distributorId, form.vehicleId);
  const lastKm = odometer.status === 'ready' ? odometer.data : null;

  const change = (patch: Partial<ShiftForm>, field: ShiftFormField) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors(({ [field]: _field, form: _form, ...rest }) => rest);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const read = readShiftForm(form, { vehicles, helpers }, lastKm);
    if (!read.ok) return setErrors(read.errors);
    if (!isOnline) return undefined;
    void run(async () => {
      try {
        await openShift(distributorId, driverUid, read.input);
        onOpened();
      } catch (error) {
        setErrors(shiftFormErrorsOf(error, lastKm));
      }
    });
    return undefined;
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      aria-label="Abrir jornada"
      className="flex max-w-2xl flex-col gap-7"
    >
      <VehicleChoice
        vehicles={vehicles}
        value={form.vehicleId}
        error={errors.vehicleId}
        onChange={(vehicleId) => change({ vehicleId, helperId: null }, 'vehicleId')}
      />
      {takesHelper && (
        <HelperChoice
          helpers={helpers}
          value={form.helperId}
          error={errors.helperId}
          onChange={(helperId) => change({ helperId }, 'helperId')}
        />
      )}
      <LoadFields
        products={products}
        load={form.load}
        capacity={vehicle?.capacityCylinders ?? null}
        error={errors.load}
        onChange={(productId, text) =>
          change({ load: { ...form.load, [productId]: text } }, 'load')
        }
      />
      <TextField
        label="Kilometraje al salir"
        name="odometer"
        inputMode="numeric"
        autoComplete="off"
        maxLength={String(MAX_ODOMETER_KM).length}
        className={ODOMETER_FIELD}
        hint={`Los kilómetros que marca el tablero.${lastKm === null ? '' : ` Este vehículo volvió la última vez con ${formatKm(lastKm)}.`}`}
        value={form.odometer}
        error={errors.startOdometerKm}
        onChange={(event) => change({ odometer: event.target.value }, 'startOdometerKm')}
      />
      <FormStatus error={errors.form} isOnline={isOnline} offlineText={OFFLINE_TEXT} />
      <Button
        type="submit"
        variant="ink"
        size="lg"
        className="h-14 rounded-lg"
        loading={isRunning}
        loadingLabel="Enviando…"
        disabled={!isOnline}
      >
        Pedir salida
      </Button>
    </form>
  );
}
