import { BookUser } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { CheckboxField } from '@/components/common/checkbox-field';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import { formatPhone } from '@/domain/tenancy/contact-links';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';
import { cardLabel, cardReplacesTyped, isCardInForm } from '@/features/orders/phone-order-book';
import { type PhoneOrderForm, phoneOrderPatchOfCard } from '@/features/orders/phone-order-form';
import { ICON_STROKE } from '@/lib/icons';
import type { ReloadableResource } from '@/lib/use-async-resource';

type BookOfferProps = {
  /** The card of the number typed: read only once it is a whole mobile. */
  card: ReloadableResource<CustomerCard | null>;
  form: PhoneOrderForm;
  change: (patch: Partial<PhoneOrderForm>) => void;
};

/**
 * PLAN 4.9: the number typed has a card in the book, so the form offers to fill itself in with it.
 * Over something already written that differs, it asks first (never overwrites in silence).
 */
export function PhoneOrderBookOffer({ card, form, change }: BookOfferProps) {
  const [isAsking, setAsking] = useState(false);
  if (card.status === 'error') {
    return (
      <InlineAlert tone="info">
        <p>{PHONE_BOOK_COPY.failed}</p>
        <Button variant="line" size="sm" className="mt-2" onClick={card.reload}>
          {PHONE_BOOK_COPY.retry}
        </Button>
      </InlineAlert>
    );
  }
  if (card.status !== 'ready' || card.data === null) return null;
  const found = card.data;
  if (isCardInForm(form, found)) {
    return (
      <p className="flex items-start gap-2 text-sm font-semibold text-muted-foreground">
        <BookUser aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={ICON_STROKE} />
        {PHONE_BOOK_COPY.applied}
      </p>
    );
  }
  const who = cardLabel(found, formatPhone(found.phone));
  const use = () => {
    setAsking(false);
    change({ ...phoneOrderPatchOfCard(found), cardPoint: found.point });
  };
  if (isAsking) {
    return (
      <ConfirmPanel
        title={PHONE_BOOK_COPY.replaceQuestion}
        onEscape={() => setAsking(false)}
        actions={
          <>
            <Button variant="line" onClick={() => setAsking(false)}>
              {PHONE_BOOK_COPY.keep}
            </Button>
            <Button variant="ink" onClick={use}>
              {PHONE_BOOK_COPY.replaceConfirm}
            </Button>
          </>
        }
      >
        <p className="mt-1 text-sm text-muted-foreground">{PHONE_BOOK_COPY.replaceEffect}</p>
      </ConfirmPanel>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-flame-soft p-3.5 text-flame-text">
      <div className="flex min-w-0 items-start gap-2.5">
        <BookUser aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={ICON_STROKE} />
        <div className="min-w-0 text-[0.9375rem]">
          <p className="font-semibold">{PHONE_BOOK_COPY.found}</p>
          <p className="mt-1">
            {PHONE_BOOK_COPY.forgetWhen} {PHONE_BOOK_COPY.forget}
          </p>
        </div>
      </div>
      <Button
        variant="line"
        size="sm"
        className="self-start"
        onClick={() => (cardReplacesTyped(form, found) ? setAsking(true) : use())}
      >
        {PHONE_BOOK_COPY.use(who)}
      </Button>
    </div>
  );
}

type SaveToBookProps = {
  checked: boolean;
  distributorName: string;
  onChange: (checked: boolean) => void;
};

/**
 * "Guardar en la libreta de clientes": what to ask first, the box (unticked, never required) and
 * when to tick it (docs/legal/avisos-pedidos.md §3b).
 */
export function PhoneOrderSaveToBook({ checked, distributorName, onChange }: SaveToBookProps) {
  return (
    <div className="flex flex-col gap-3">
      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-semibold">
          {PHONE_BOOK_COPY.scriptTitle}
        </summary>
        <p className="text-muted-foreground">{PHONE_BOOK_COPY.script(distributorName)}</p>
      </details>
      <CheckboxField
        name="saveToBook"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      >
        {PHONE_BOOK_COPY.saveLabel}
      </CheckboxField>
      <p className="pl-9 text-sm text-muted-foreground">{PHONE_BOOK_COPY.saveHint}</p>
    </div>
  );
}
