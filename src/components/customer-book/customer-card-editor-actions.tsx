import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { BOOK_COPY } from '@/features/customers/book-messages';

type CustomerCardEditorActionsProps = {
  /** The form "Guardar ficha" submits. */
  formId: string;
  canWrite: boolean;
  isOnline: boolean;
  isRunning: boolean;
  /** What failed on the last save, if anything. */
  problem: string | null;
  onClose: () => void;
};

/** "Guardar ficha" and the way back, with what stops the save right over them. */
export function CustomerCardEditorActions(props: CustomerCardEditorActionsProps) {
  const { formId, canWrite, isOnline, isRunning, problem, onClose } = props;
  return (
    <>
      {canWrite && !isOnline && (
        <InlineAlert tone="info">Sin conexión: no se puede guardar ahora.</InlineAlert>
      )}
      {/* Right over "Guardar ficha", where the eyes are after the tap. */}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      <div className="flex flex-wrap gap-3">
        {canWrite && (
          <Button
            type="submit"
            form={formId}
            variant="ink"
            loading={isRunning}
            loadingLabel="Guardando…"
            disabled={!isOnline}
          >
            Guardar ficha
          </Button>
        )}
        <Button variant="line" onClick={onClose}>
          {canWrite ? 'Cancelar' : BOOK_COPY.back}
        </Button>
      </div>
    </>
  );
}
