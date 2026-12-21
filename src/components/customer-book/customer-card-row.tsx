import { MapPin, MapPinOff } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { type CustomerCard, isExpiredCard } from '@/domain/customers/customer-book';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { OfficeActor } from '@/features/customers/block-actions';
import { removeCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError } from '@/features/tenancy/tenancy-messages';
import { formatDate } from '@/lib/format-date';
import { GLYPH_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { cn } from '@/lib/utils';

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
  onEdit: (card: CustomerCard) => void;
  onRemoved: () => void;
};

/** What a card is called: its name, or its phone in groups of three when nobody named it. */
export const nameOfCard = (card: CustomerCard): string => card.name ?? formatPhone(card.phone);

function PointTag({ hasPoint }: { hasPoint: boolean }) {
  const Icon = hasPoint ? MapPin : MapPinOff;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold',
        hasPoint ? 'bg-flame-soft text-flame-text' : 'bg-muted text-muted-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-3" strokeWidth={GLYPH_STROKE} />
      {hasPoint ? BOOK_COPY.withPoint : BOOK_COPY.withoutPoint}
    </span>
  );
}

/** One card of the book: who, where, whether it has a point, and "Editar" / "Borrar". */
export function CustomerCardRow(props: CustomerCardRowProps) {
  const { distributorId, card, actor, canWrite, now, isOpen, onEdit, onRemoved } = props;
  const [isAsking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const who = nameOfCard(card);
  const since = card.lastOrderAt ?? card.updatedAt;
  const isExpired = since !== null && isExpiredCard(card, now);

  const confirm = () =>
    void run(async () => {
      setProblem(null);
      try {
        await removeCard(distributorId, actor, card);
        toast.success(BOOK_COPY.removed);
        onRemoved();
      } catch (error) {
        setProblem(describeTenancyError(error));
        setAsking(false);
      }
    });

  return (
    <li className={cn('flex flex-col gap-3 py-4', isOpen && 'rounded-lg bg-muted px-3 lg:-mx-3')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold wrap-anywhere">
            {card.name ?? <span className="text-muted-foreground">{BOOK_COPY.noName}</span>}
            <PointTag hasPoint={card.point !== null} />
          </p>
          <p className="text-sm font-semibold tabular-nums">{formatPhone(card.phone)}</p>
          {card.addressLine && <p className="mt-1 text-sm wrap-anywhere">{card.addressLine}</p>}
          {card.reference && (
            <p className="text-sm text-muted-foreground wrap-anywhere">{card.reference}</p>
          )}
        </div>
        {!isAsking && (
          <div className="flex gap-2">
            <Button variant="line" size="sm" onClick={() => onEdit(card)}>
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
      {isExpired && (
        <InlineAlert tone="warning">
          {BOOK_COPY.expired(formatDate(since, DEFAULT_TIMEZONE))}
        </InlineAlert>
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking && (
        <ConfirmPanel
          title={BOOK_COPY.removeQuestion(who)}
          onEscape={() => setAsking(false)}
          actions={
            <>
              <Button variant="line" onClick={() => setAsking(false)}>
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
          {!isOnline && (
            <p className="mt-2 text-sm font-semibold">Sin conexión: no se puede borrar ahora.</p>
          )}
        </ConfirmPanel>
      )}
    </li>
  );
}
