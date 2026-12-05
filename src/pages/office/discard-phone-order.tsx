import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';

type DiscardPhoneOrderProps = {
  onKeep: () => void;
  onDiscard: () => void;
};

/** The question before what was typed in a phone order is lost. */
export function DiscardPhoneOrder({ onKeep, onDiscard }: DiscardPhoneOrderProps) {
  return (
    <ConfirmPanel
      title="¿Descartar este pedido?"
      actions={
        <>
          <Button variant="line" onClick={onKeep}>
            Seguir con el pedido
          </Button>
          <Button variant="ink" onClick={onDiscard}>
            Descartar
          </Button>
        </>
      }
    >
      <p className="mt-1 text-sm text-muted-foreground">
        Lo que escribiste del pedido por teléfono se pierde.
      </p>
    </ConfirmPanel>
  );
}
