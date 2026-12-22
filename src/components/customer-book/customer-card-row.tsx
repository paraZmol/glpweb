import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { type CustomerCard, expiredSinceOf } from '@/domain/customers/customer-book';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { OfficeActor } from '@/features/customers/block-actions';
import { removeCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError } from '@/features/tenancy/tenancy-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';
import { ExpiredTag, PointTag } from './customer-card-tags';

type CustomerCardRowProps = {
  distributorId: string;
  card: CustomerCard;
  actor: OfficeActor;
  /** False when the distributor is read-only: the card is shown, nothing changes. */
  canWrite: boolean;
  /** When the screen opened: a card 12 months without orders is marked (legal §3b). */
  now: Date;
  /** This card is open in the editor. */
  isOpen: boolean;
  /** The editor of this card just closed: the focus comes back to its "Editar". */
  takesFocus: boolean;
  onFocused: () => void;
  onEdit: (card: CustomerCard) => void;
  onRemoved: () => void;
};

/** What a card is called: its name, or its phone in groups of three when nobody named it. */
const nameOfCard = (card: CustomerCard): string => card.name ?? formatPhone(card.phone);

/** One card of the book: who, where, whether it has a point, and "Editar" / "Borrar". */
export function CustomerCardRow(props: CustomerCardRowProps) {
  const { distributorId, card, actor, canWrite, now, isOpen, onEdit, onRemoved } = props;
  const { takesFocus, onFocused } = props;
  const [isAsking, setAsking] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const who = nameOfCard(card);
  // The long text of legal §3b lives in the editor; the row carries only the mark.
  const isExpired = expiredSinceOf(card, now) !== null;

  useEffect(() => {
    if (!takesFocus) return;
    editRef.current?.focus();
    onFocused();
  }, [takesFocus, onFocused]);

  const back = () => {
    setAsking(false);
    setProblem(null);
  };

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
    <li
      aria-current={isOpen || undefined}
      className={cn(
        'flex flex-col gap-3 py-4',
        isOpen && 'rounded-lg bg-muted px-3 inset-ring-2 inset-ring-foreground lg:-mx-3',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold wrap-anywhere">
            {card.name ?? <span className="text-muted-foreground">{BOOK_COPY.noName}</span>}
            <PointTag hasPoint={card.point !== null} />
            {isExpired && <ExpiredTag />}
          </p>
          <p className="text-sm font-semibold tabular-nums">{formatPhone(card.phone)}</p>
          {card.addressLine && <p className="mt-1 text-sm wrap-anywhere">{card.addressLine}</p>}
          {card.reference && (
            <p className="text-sm text-muted-foreground wrap-anywhere">{card.reference}</p>
          )}
        </div>
        {!isAsking && (
          <div className="flex gap-2">
            <Button ref={editRef} variant="line" size="sm" onClick={() => onEdit(card)}>
              {canWrite ? BOOK_COPY.edit : BOOK_COPY.view}
              <span className="sr-only"> la ficha de {who}</span>
            </Button>
            {canWrite && (
              <Button variant="line" size="sm" onClick={() => setAsking(true)}>
                {BOOK_COPY.remove}
                <span className="sr-only"> la ficha de {who}</span>
              </Button>
            )}
          </div>
        )}
      </div>
      {isAsking && (
        <ConfirmPanel
          title={BOOK_COPY.removeQuestion(who)}
          onEscape={() => back()}
          actions={
            <>
              <Button variant="line" onClick={() => back()}>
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
      )}
    </li>
  );
}
