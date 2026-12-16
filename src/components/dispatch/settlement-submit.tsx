import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { SETTLEMENT_NOTE_MAX_LENGTH } from '@/domain/shifts/constants';
import {
  SETTLE_BUTTON,
  SETTLEMENT_NOTE_HINT,
  SETTLEMENT_NOTE_LABEL,
  SETTLEMENT_RESPONSIBILITY,
} from '@/features/shifts/settlement-copy';
import { formatKm } from '@/features/shifts/shift-messages';
import { NoteField } from './note-field';

type SettlementSubmitProps = {
  driverName: string;
  /** Any count differs: the note is asked for (and required). */
  hasMismatch: boolean;
  note: string;
  onNote: (note: string) => void;
  noteError?: string;
  problem: string | null;
  /** What goes back to the plant, said in the question. */
  returns: { full: number; empties: number };
  /** The odometers as the owner corrected them, said in the question; null when kept. */
  corrected: { startKm: number | null; endKm: number | null } | null;
  isConfirming: boolean;
  isRunning: boolean;
  isOnline: boolean;
  onAsk: () => void;
  onBack: () => void;
  onConfirm: () => void;
};

/** The note any difference requires, the button, what it means, and its one confirmation. */
export function SettlementSubmit(props: SettlementSubmitProps) {
  const { returns, isConfirming, isRunning } = props;
  return (
    <div className="flex flex-col gap-4">
      {props.hasMismatch && (
        <NoteField
          label={SETTLEMENT_NOTE_LABEL}
          hint={SETTLEMENT_NOTE_HINT}
          value={props.note}
          onChange={props.onNote}
          maxLength={SETTLEMENT_NOTE_MAX_LENGTH}
          {...(props.noteError ? { error: props.noteError } : {})}
        />
      )}
      {props.problem && <InlineAlert tone="error">{props.problem}</InlineAlert>}
      {!props.isOnline && (
        <InlineAlert tone="info">Sin conexión: para liquidar necesitas internet.</InlineAlert>
      )}
      {isConfirming ? (
        <ConfirmPanel
          title={`¿Liquidar la jornada de ${props.driverName}?`}
          actions={
            <>
              <Button variant="line" disabled={isRunning} onClick={props.onBack}>
                Volver
              </Button>
              <Button
                variant="ink"
                loading={isRunning}
                loadingLabel="Liquidando…"
                disabled={!props.isOnline}
                onClick={props.onConfirm}
              >
                Sí, liquidar
              </Button>
            </>
          }
        >
          <p className="mt-1 text-[0.9375rem] text-muted-foreground tabular-nums">
            Vuelven a planta {returns.full} llenos y {returns.empties} vacíos. La jornada se cierra
            y la liquidación no se puede cambiar.
          </p>
          {props.corrected && (
            <p className="mt-1 text-[0.9375rem] text-muted-foreground tabular-nums">
              Con el kilometraje corregido: salida {formatKm(props.corrected.startKm ?? 0)}, llegada{' '}
              {formatKm(props.corrected.endKm ?? 0)}.
            </p>
          )}
        </ConfirmPanel>
      ) : (
        <Button className="w-full" disabled={!props.isOnline} onClick={props.onAsk}>
          {SETTLE_BUTTON}
        </Button>
      )}
      <p className="text-sm text-muted-foreground">{SETTLEMENT_RESPONSIBILITY}</p>
    </div>
  );
}
