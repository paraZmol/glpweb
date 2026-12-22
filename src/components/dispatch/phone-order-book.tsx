import { BookUser } from 'lucide-react';
import { type Ref, useState } from 'react';
import { Button } from '@/components/common/button';
import { CheckboxField } from '@/components/common/checkbox-field';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import type { CustomerCard } from '@/domain/customers/customer-book';
import { formatPhone } from '@/domain/tenancy/contact-links';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';
import {
  cardLabel,
  cardReplacesTyped,
  isCardInForm,
  replacedFields,
} from '@/features/orders/phone-order-book';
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
            {/* The way back takes the focus: a quick Enter keeps what was typed. */}
            <Button variant="line" autoFocus onClick={() => setAsking(false)}>
              {PHONE_BOOK_COPY.keep}
            </Button>
            <Button variant="ink" onClick={use}>
              {PHONE_BOOK_COPY.replaceConfirm}
            </Button>
          </>
        }
      >
        <p className="mt-1 text-sm text-muted-foreground">{PHONE_BOOK_COPY.replaceEffect}</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {replacedFields(form, found).map((field) => (
            <li key={field.label} className="wrap-anywhere">
              <span className="font-semibold">{field.label}</span> · Escrito: {field.typed} →
              Libreta: {field.fromCard}
            </li>
          ))}
        </ul>
      </ConfirmPanel>
    );
  }
  // One line right under the phone (the rest of the form must stay in view on a phone), then
  // what §3b of docs/legal/avisos-pedidos.md asks the staff to do.
  return (
    <div role="status" className="rounded-lg bg-flame-soft px-3 py-2 text-flame-text">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="flex min-w-0 items-center gap-2 font-semibold">
          <BookUser aria-hidden="true" className="size-4 shrink-0" strokeWidth={ICON_STROKE} />
          <span className="wrap-anywhere">{PHONE_BOOK_COPY.strip(who)}</span>
        </p>
        <Button
          variant="line"
          size="sm"
          onClick={() => (cardReplacesTyped(form, found) ? setAsking(true) : use())}
        >
          {PHONE_BOOK_COPY.applyShort}
          <span className="sr-only"> de {who}</span>
        </Button>
      </div>
      <p className="mt-1 text-sm">{PHONE_BOOK_COPY.found}</p>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 font-semibold">
          {PHONE_BOOK_COPY.forgetWhen}
        </summary>
        <p>{PHONE_BOOK_COPY.forget}</p>
      </details>
    </div>
  );
}

type SaveToBookProps = {
  checked: boolean;
  distributorName: string;
  onChange: (checked: boolean) => void;
  /** Said in place of the line under the box (the book's own "Crear ficha" requires the box). */
  error?: string | undefined;
  boxRef?: Ref<HTMLInputElement>;
  /** False in the book, where no order is registered: the script leaves out "Si no acepta…". */
  withOrder?: boolean;
};

/**
 * "Guardar en la libreta de clientes": what to read to the person first (folded), the box
 * (unticked) and, always in view, the line that points back to that text
 * (docs/legal/avisos-pedidos.md §3b).
 */
export function PhoneOrderSaveToBook(props: SaveToBookProps) {
  const { checked, distributorName, onChange, error, boxRef, withOrder = true } = props;
  return (
    <div className="flex flex-col gap-3">
      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-semibold">
          {PHONE_BOOK_COPY.scriptTitle}
        </summary>
        <p className="text-muted-foreground">{PHONE_BOOK_COPY.script(distributorName)}</p>
        {withOrder && <p className="mt-2 font-semibold">{PHONE_BOOK_COPY.scriptAfter}</p>}
      </details>
      <CheckboxField
        ref={boxRef}
        name="saveToBook"
        checked={checked}
        error={error}
        onChange={(event) => onChange(event.target.checked)}
      >
        {PHONE_BOOK_COPY.saveLabel}
      </CheckboxField>
      {!error && <p className="pl-9 text-sm text-muted-foreground">{PHONE_BOOK_COPY.saveHint}</p>}
    </div>
  );
}
