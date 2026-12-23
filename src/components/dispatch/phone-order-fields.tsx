import { type RefObject, useEffect, useState } from 'react';
import { TextField } from '@/components/common/text-field';
import {
  ADDRESS_LINE_MAX_LENGTH,
  ADDRESS_REFERENCE_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
} from '@/domain/tenancy/constants';
import { customerIdOf } from '@/domain/customers/customer-book';
import { useCustomerCard } from '@/features/customers/use-customer-book';
import { useKeptResource } from '@/lib/use-last-ready';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';
import {
  clearsCardData,
  phoneOrderCardFound,
  phoneOrderPatchOfPhone,
} from '@/features/orders/phone-order-book';
import type { PhoneOrderErrors, PhoneOrderForm } from '@/features/orders/phone-order-form';
import { PhoneOrderBookOffer } from './phone-order-book';
import { PhoneOrderSaveToBook } from './phone-order-save-to-book';
import { PhoneOrderInformed } from './phone-order-notices';

type PhoneOrderFieldsProps = {
  /** Its book of customers: the number typed may have a card (PLAN 4.9). */
  distributor: { id: string; name: string };
  form: PhoneOrderForm;
  errors: PhoneOrderErrors;
  change: (patch: Partial<PhoneOrderForm>) => void;
  /** The name is where the keyboard starts: the call is on. */
  nameRef: RefObject<HTMLInputElement | null>;
};

/**
 * Who calls and where to: name, mobile, address and its reference. A whole mobile is looked up in
 * the book of customers, which offers its card; the caller can be kept in it.
 */
export function PhoneOrderFields(props: PhoneOrderFieldsProps) {
  const { distributor, form, errors, change, nameRef } = props;
  const phone = customerIdOf(form.phone);
  // Read again on a return to the window: the offer (and its open question) stays meanwhile.
  const card = useKeptResource(
    useCustomerCard(distributor.id, form.phone),
    phone ? `${distributor.id}:${phone}` : null,
  );
  // A card found is remembered for the call: the person already said yes (legal §3b).
  const foundPhone = card.status === 'ready' ? (card.data?.phone ?? null) : null;
  useEffect(() => {
    const patch = foundPhone && phoneOrderCardFound(form, foundPhone);
    if (patch) change(patch);
  }, [foundPhone, form, change]);
  // Another number emptied what a card had filled in: said under the field, until a card fills it again.
  const [hasCleared, setCleared] = useState(false);
  const isClearedShown = hasCleared && form.fromCard === null;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          ref={nameRef}
          label="Nombre de quien llama"
          name="customerName"
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          value={form.name}
          onChange={(event) => change({ name: event.target.value })}
          error={errors.name}
        />
        <TextField
          label="Celular"
          name="customerPhone"
          type="tel"
          inputMode="tel"
          value={form.phone}
          // Another number is another person: what the previous card filled in goes with it.
          onChange={(event) => {
            const patch = phoneOrderPatchOfPhone(form, event.target.value);
            if (clearsCardData(patch)) setCleared(true);
            change(patch);
          }}
          error={errors.phone}
          hint={
            <>
              Nueve dígitos, empieza con 9.
              <span role="status" className="block font-semibold text-foreground">
                {isClearedShown ? PHONE_BOOK_COPY.cleared : ''}
              </span>
            </>
          }
        />
      </div>
      {/* A new number is a new offer: an open question never carries over to it. */}
      <PhoneOrderBookOffer key={phone ?? ''} card={card} form={form} change={change} />
      <TextField
        label="Dirección"
        name="addressLine"
        maxLength={ADDRESS_LINE_MAX_LENGTH}
        value={form.addressLine}
        onChange={(event) => change({ addressLine: event.target.value })}
        error={errors.addressLine}
        hint="Calle, número y distrito."
      />
      <TextField
        label="Referencia (opcional)"
        name="reference"
        maxLength={ADDRESS_REFERENCE_MAX_LENGTH}
        value={form.reference}
        onChange={(event) => change({ reference: event.target.value })}
        error={errors.reference}
        hint="Por ejemplo: portón verde, frente al parque."
      />
      <PhoneOrderInformed
        checked={form.informed}
        error={errors.informed}
        onChange={(informed) => change({ informed })}
      />
      <PhoneOrderSaveToBook
        checked={form.saveToBook}
        distributorName={distributor.name}
        onChange={(saveToBook) => change({ saveToBook })}
      />
    </>
  );
}
