import { useEffect, useRef } from 'react';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { SETTLEMENT_NOTE_MAX_LENGTH } from '@/domain/shifts/constants';
import {
  SETTLE_BUTTON,
  SETTLE_COST,
  SETTLE_QUESTION,
  SETTLEMENT_NOTE_HINT,
  SETTLEMENT_NOTE_LABEL,
  SETTLEMENT_RESPONSIBILITY,
} from '@/features/shifts/settlement-copy';
import { formatKm } from '@/features/shifts/shift-messages';
import { NoteField } from './note-field';

type SettlementSubmitProps = {
  /** Any count differs: the note is asked for (and required). */
  hasMismatch: boolean;
  note: string;
  onNote: (note: string) => void;
  noteError?: string;
  problem: string | null;
  /** Every difference in words, said in the question; null when everything squares. */
  differences: string | null;
  /** What goes back to the plant, said in the question. */
  returns: { full: number; empties: number };
  /** The odometers as the owner corrected them, said in the question; null when kept. */
  corrected: { startKm: number | null; endKm: number | null } | null;
  isConfirming: boolean;
  isRunning: boolean;
  isOnline: boolean;
  /** Opens the question; says whether the note is what is missing. */
  onAsk: () => 'ok' | 'note' | 'other';
  onBack: () => void;
  onConfirm: () => void;
};

/** The note any difference requires, the button, what it means, and its one confirmation. */
export function SettlementSubmit(props: SettlementSubmitProps) {
  const { returns, isConfirming, isRunning } = props;
  const noteRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const wasAsked = useRef(false);
  // The question closed (the way back, or a refused write): the focus returns to the button that
  // opened it instead of falling to the page.
  useEffect(() => {
    if (isConfirming) wasAsked.current = true;
    else if (wasAsked.current) {
      wasAsked.current = false;
      askRef.current?.querySelector('button')?.focus();
    }
  }, [isConfirming]);
  const ask = () => {
    // The note is what is missing: the focus goes to it, not to the top of the page.
    if (props.onAsk() === 'note') noteRef.current?.querySelector('textarea')?.focus();
  };
  return (
    <div className="flex flex-col gap-4">
      {props.hasMismatch && (
        <div ref={noteRef}>
          <NoteField
            label={SETTLEMENT_NOTE_LABEL}
            hint={SETTLEMENT_NOTE_HINT}
            value={props.note}
            onChange={props.onNote}
            maxLength={SETTLEMENT_NOTE_MAX_LENGTH}
            {...(props.noteError ? { error: props.noteError } : {})}
          />
        </div>
      )}
      {props.problem && <InlineAlert tone="error">{props.problem}</InlineAlert>}
      {!props.isOnline && (
        <InlineAlert tone="info">Sin conexión: para liquidar necesitas internet.</InlineAlert>
      )}
      {isConfirming ? (
        <ConfirmPanel
          title={SETTLE_QUESTION}
          // Not while it settles: the answer is on its way.
          onEscape={isRunning ? undefined : props.onBack}
          actions={
            <>
              <Button variant="line" disabled={isRunning} onClick={props.onBack}>
                Volver a revisar
              </Button>
              <Button
                variant="ink"
                loading={isRunning}
                loadingLabel="Liquidando…"
                disabled={!props.isOnline}
                onClick={props.onConfirm}
              >
                Liquidar
              </Button>
            </>
          }
        >
          <p className="mt-1 text-[0.9375rem] text-muted-foreground">{SETTLE_COST}</p>
          {props.differences && (
            <p className="mt-1 text-[0.9375rem] font-semibold tabular-nums">{props.differences}</p>
          )}
          <p className="mt-1 text-[0.9375rem] text-muted-foreground tabular-nums">
            Vuelven a planta {returns.full} llenos y {returns.empties} vacíos.
          </p>
          {props.corrected && (
            <p className="mt-1 text-[0.9375rem] text-muted-foreground tabular-nums">
              Con el kilometraje corregido: salida {formatKm(props.corrected.startKm ?? 0)}, llegada{' '}
              {formatKm(props.corrected.endKm ?? 0)}.
            </p>
          )}
        </ConfirmPanel>
      ) : (
        <div ref={askRef}>
          <Button className="w-full" disabled={!props.isOnline} onClick={ask}>
            {SETTLE_BUTTON}
          </Button>
        </div>
      )}
      <p className="text-sm text-muted-foreground">{SETTLEMENT_RESPONSIBILITY}</p>
    </div>
  );
}
