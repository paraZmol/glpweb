import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import type { OfficeActor } from '@/features/customers/block-actions';
import { removeCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError } from '@/features/tenancy/tenancy-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type CustomerCardRemoveProps = {
  distributorId: string;
  actor: OfficeActor;
  card: CustomerCard;
  /** What the card is called in the question. */
  who: string;
  /** "Volver" or Esc: the question closes and nothing changes. */
  onBack: () => void;
  onRemoved: () => void;
};

/** "¿Borrar de la libreta?": the second step of "Borrar", in the place of the row's buttons. */
export function CustomerCardRemove(props: CustomerCardRemoveProps) {
  const { distributorId, actor, card, who, onBack, onRemoved } = props;
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  const confirm = () =>
    void run(async () => {
      setProblem(null);
      try {
        await removeCard(distributorId, actor, card);
        toast.success(BOOK_COPY.removed);
        onRemoved();
      } catch (error) {
        // The question stays open with what failed: the person tries again or goes back.
        setProblem(describeTenancyError(error));
      }
    });

  return (
    <ConfirmPanel
      title={BOOK_COPY.removeQuestion(who)}
      onEscape={onBack}
      actions={
        <>
          <Button variant="line" onClick={onBack}>
            Volver
          </Button>
          <Button
            variant="ink"
            loading={isRunning}
            loadingLabel="Borrando…"
            disabled={!isOnline}
            onClick={confirm}
          >
            {BOOK_COPY.removeConfirm}
          </Button>
        </>
      }
    >
      <p className="mt-1 text-sm text-muted-foreground">{BOOK_COPY.removeEffect}</p>
      {problem && (
        <InlineAlert tone="error" className="mt-3">
          {problem}
        </InlineAlert>
      )}
      {!isOnline && (
        <p className="mt-2 text-sm font-semibold">Sin conexión: no se puede borrar ahora.</p>
      )}
    </ConfirmPanel>
  );
}
