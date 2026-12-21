import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';

type PhoneOrderActionsProps = {
  /** The id of the form that "Registrar pedido" sends. */
  formId: string;
  /** What the last send answered when it failed. */
  problem: string | null;
  isOnline: boolean;
  isSending: boolean;
  onDiscard: () => void;
};

/** The end of the phone order: why it failed, why it cannot be sent now, and its two buttons. */
export function PhoneOrderActions({
  formId,
  problem,
  isOnline,
  isSending,
  onDiscard,
}: PhoneOrderActionsProps) {
  return (
    <>
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {!isOnline && (
        <InlineAlert tone="info">Sin conexión: no se puede registrar ahora.</InlineAlert>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          form={formId}
          loading={isSending}
          loadingLabel="Registrando…"
          disabled={!isOnline}
        >
          Registrar pedido
        </Button>
        <Button variant="line" onClick={onDiscard}>
          Descartar
        </Button>
      </div>
    </>
  );
}
