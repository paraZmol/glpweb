import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { SettledShiftRow } from '@/components/dispatch/settled-shift-row';
import { Panel } from '@/components/layout/page-header';
import { SETTLED_SHIFTS_LIMIT } from '@/domain/shifts/constants';
import type { Shift } from '@/domain/shifts/shift';
import { OfflineError } from '@/domain/tenancy/errors';
import type { ReloadableResource } from '@/lib/use-async-resource';

type SettledShiftsProps = {
  /** The latest settled shifts (`useSettledShifts`), read by the page. */
  resource: ReloadableResource<Shift[]>;
  /** What was last read, kept while it is read again. */
  shifts: readonly Shift[] | null;
  isOwner: boolean;
};

function Body({ resource, shifts, isOwner }: SettledShiftsProps) {
  if (resource.status === 'error' && !shifts) {
    return (
      <div className="flex flex-col items-start gap-3">
        <InlineAlert tone="error">
          {resource.error instanceof OfflineError
            ? 'Sin conexión: no pudimos cargar las liquidadas.'
            : 'No pudimos cargar las liquidadas.'}
        </InlineAlert>
        <Button variant="line" size="sm" onClick={resource.reload}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (!shifts) {
    return (
      <LoadingRegion label="Cargando las liquidadas" className="flex flex-col gap-3">
        <Bone className="h-12 rounded-lg" />
        <Bone className="h-12 rounded-lg" />
      </LoadingRegion>
    );
  }
  if (shifts.length === 0) {
    return (
      <p className="text-muted-foreground">
        Todavía no hay jornadas liquidadas. Aparecen aquí cuando el titular liquida una.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y">
      {shifts.map((shift) => (
        <SettledShiftRow key={shift.id} shift={shift} isOwner={isOwner} />
      ))}
    </ul>
  );
}

/**
 * "Liquidadas" of `/central/jornadas` (PLAN §11, 2026-12-16): the latest settled shifts, the last
 * one back first. The owner opens each settlement; the dispatcher sees the list and each shift
 * without its money.
 */
export function SettledShifts(props: SettledShiftsProps) {
  return (
    <section aria-labelledby="liquidadas" className="flex flex-col gap-3">
      <div>
        <h2 id="liquidadas" className="flex items-baseline gap-2 text-lg font-bold">
          Liquidadas
          {props.shifts && (
            <span className="text-base font-semibold text-muted-foreground tabular-nums">
              {props.shifts.length}
            </span>
          )}
        </h2>
        <p className="text-sm text-muted-foreground">
          {props.isOwner
            ? `Las ${SETTLED_SHIFTS_LIMIT} últimas, la más reciente primero. Abre una para ver su liquidación.`
            : `Las ${SETTLED_SHIFTS_LIMIT} últimas, la más reciente primero. La liquidación la ven solo el titular y quien repartió.`}
        </p>
      </div>
      <Panel dense>
        <Body {...props} />
      </Panel>
    </section>
  );
}
