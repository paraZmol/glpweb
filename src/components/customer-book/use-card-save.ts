import { useState } from 'react';
import { toast } from 'sonner';
import type { CustomerCard, CustomerCardForm } from '@/domain/customers/customer-book';
import { CardGoneError } from '@/domain/customers/errors';
import { InvalidInputError } from '@/domain/tenancy/errors';
import type { OfficeActor } from '@/features/customers/block-actions';
import { saveCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError, fieldMessagesOf } from '@/features/tenancy/tenancy-messages';
import { useAsyncAction } from '@/lib/use-async-action';

/** Long enough to read why nothing was saved, since the editor closes at once. */
const GONE_NOTICE_MS = 8_000;

type CardSaveTarget = {
  distributorId: string;
  actor: OfficeActor;
  /** The card opened to edit, or null for a new one. */
  card: CustomerCard | null;
  onSaved: () => void;
  /** The card was deleted elsewhere while open: nothing was saved, the editor goes away. */
  onGone: () => void;
};

/**
 * "Guardar ficha" of the editor: the misses by field, or the problem said under the buttons. A
 * card deleted meanwhile is not written again (role-walker, 2026-12-23): a toast says why and
 * the editor closes.
 */
export function useCardSave({ distributorId, actor, card, onSaved, onGone }: CardSaveTarget) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const { isRunning, run } = useAsyncAction();
  const save = (form: CustomerCardForm) =>
    void run(async () => {
      setProblem(null);
      try {
        await saveCard(distributorId, actor, form, card);
        toast.success(BOOK_COPY.saved);
        onSaved();
      } catch (error) {
        if (error instanceof CardGoneError) {
          toast.error(BOOK_COPY.gone, { duration: GONE_NOTICE_MS });
          return onGone();
        }
        setErrors(fieldMessagesOf(error));
        if (!(error instanceof InvalidInputError)) setProblem(describeTenancyError(error));
      }
    });
  return { errors, setErrors, problem, isRunning, save };
}
