import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { MAX_SHIFT_KM } from '@/domain/shifts/constants';
import { KM_TOGGLE } from '@/features/shifts/settlement-copy';
import type { OdometerDraft, OdometerReading } from '@/features/shifts/settlement-odometer';
import { formatKm } from '@/features/shifts/shift-messages';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { KmField } from './settlement-km-field';

type SettlementOdometerProps = {
  draft: OdometerDraft;
  reading: OdometerReading;
  declared: { startKm: number; endKm: number | null };
  onChange: (change: Partial<OdometerDraft>) => void;
  disabled: boolean;
};

/** The odometers in one line, for the folded group: what stays if nobody corrects them. */
function kmLine(reading: OdometerReading): string {
  const { startKm, endKm, runKm } = reading;
  const parts = [
    startKm === null ? null : `Salida ${formatKm(startKm)}`,
    endKm === null ? null : `llegada ${formatKm(endKm)}`,
    runKm === null ? null : `recorrió ${formatKm(runKm)}`,
  ];
  return parts.filter(Boolean).join(' · ');
}

/**
 * The odometers of the shift, as the driver declared them, for the owner to correct only if one
 * is wrong (PLAN §11, 2026-12-15 and 2026-12-16): the arrival becomes the vehicle's last one, and
 * no later shift of it may leave below. Folded by default, last of the form; it opens by itself
 * when a value is out of range. Folded, the fields stay in the page (hidden) with their values.
 */
export function SettlementOdometer(props: SettlementOdometerProps) {
  const { draft, reading, declared, onChange, disabled } = props;
  const [isOpen, setOpen] = useState(false);
  const hasError = Boolean(reading.startError || reading.endError);
  const shows = isOpen || hasError;
  const groupId = useId();
  return (
    <section aria-label="Kilometraje" className="flex flex-col gap-3 border-t pt-4">
      <button
        type="button"
        aria-expanded={shows}
        aria-controls={groupId}
        onClick={() => setOpen(!shows)}
        className="flex min-h-11 w-fit items-center gap-2 rounded-md text-left text-[0.9375rem] font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
      >
        {KM_TOGGLE}
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 shrink-0', shows && 'rotate-180')}
          strokeWidth={ICON_STROKE}
        />
      </button>
      {!shows && <p className="text-sm text-muted-foreground tabular-nums">{kmLine(reading)}</p>}
      <div id={groupId} hidden={!shows} className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Lo anotó quien repartió. Corrígelo solo si está mal: el de llegada queda como el último de
          este vehículo.
        </p>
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
        <p className="text-sm text-muted-foreground tabular-nums">
          {reading.runKm === null
            ? `Una jornada suma hasta ${formatKm(MAX_SHIFT_KM)}.`
            : `Recorrió ${formatKm(reading.runKm)}. Una jornada suma hasta ${formatKm(MAX_SHIFT_KM)}.`}
        </p>
      </div>
    </section>
  );
}
