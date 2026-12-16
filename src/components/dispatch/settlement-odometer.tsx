import { useId } from 'react';
import { StateChip } from '@/components/common/state-chip';
import { FieldError } from '@/components/common/text-field';
import { Panel } from '@/components/layout/page-header';
import { MAX_ODOMETER_KM, MAX_SHIFT_KM } from '@/domain/shifts/constants';
import type { OdometerDraft, OdometerReading } from '@/features/shifts/settlement-odometer';
import { formatKm } from '@/features/shifts/shift-messages';

type KmFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What the driver wrote, said beside the field. */
  declaredKm: number | null;
  isChanged: boolean;
  error?: string | undefined;
  disabled: boolean;
};

/** One odometer of the settlement: the field, what was declared and whether it was corrected. */
function KmField(props: KmFieldProps) {
  const { label, value, declaredKm, isChanged, error, disabled } = props;
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[0.9375rem] font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={String(MAX_ODOMETER_KM).length + 2}
          value={value}
          disabled={disabled}
          onChange={(event) => props.onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-declared${error ? ` ${id}-error` : ''}`}
          className="h-12 w-36 rounded-lg border-[1.5px] border-input bg-card px-3 text-center font-heading text-lg font-bold text-foreground tabular-nums aria-invalid:border-destructive disabled:opacity-60"
        />
        <span id={`${id}-declared`} className="text-sm text-muted-foreground tabular-nums">
          {declaredKm === null ? 'Sin dato de quien repartió' : `Declaró ${formatKm(declaredKm)}`}
        </span>
        {isChanged && !error && <StateChip state="paused">Corregido</StateChip>}
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

type SettlementOdometerProps = {
  draft: OdometerDraft;
  reading: OdometerReading;
  declared: { startKm: number; endKm: number | null };
  onChange: (change: Partial<OdometerDraft>) => void;
  disabled: boolean;
};

/**
 * The odometers of the shift, as the driver declared them, for the owner to correct only if one
 * is wrong (PLAN §11, 2026-12-15 and 2026-12-16): the arrival becomes the vehicle's last one, and
 * no later shift of it may leave below.
 */
export function SettlementOdometer(props: SettlementOdometerProps) {
  const { draft, reading, declared, onChange, disabled } = props;
  return (
    <Panel dense className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">Kilometraje</h2>
        <p className="text-sm text-muted-foreground">
          Lo anotó quien repartió. Corrígelo solo si está mal: el de llegada queda como el último de
          este vehículo.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <KmField
          label="Kilometraje de salida"
          value={draft.startKm}
          onChange={(startKm) => onChange({ startKm })}
          declaredKm={declared.startKm}
          isChanged={reading.isStartChanged}
          error={reading.startError}
          disabled={disabled}
        />
        <KmField
          label="Kilometraje de llegada"
          value={draft.endKm}
          onChange={(endKm) => onChange({ endKm })}
          declaredKm={declared.endKm}
          isChanged={reading.isEndChanged}
          error={reading.endError}
          disabled={disabled}
        />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {reading.runKm === null
          ? `Una jornada suma hasta ${formatKm(MAX_SHIFT_KM)}.`
          : `Recorrió ${formatKm(reading.runKm)}. Una jornada suma hasta ${formatKm(MAX_SHIFT_KM)}.`}
      </p>
    </Panel>
  );
}
