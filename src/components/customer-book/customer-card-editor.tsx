import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextField } from '@/components/common/text-field';
import {
  CUSTOMER_ADDRESS_MAX_LENGTH,
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerCard,
  type CustomerCardForm,
  formOfCard,
} from '@/domain/customers/customer-book';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { InvalidInputError } from '@/domain/tenancy/errors';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { OfficeActor } from '@/features/customers/block-actions';
import { saveCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError, fieldMessagesOf } from '@/features/tenancy/tenancy-messages';
import { formatDate } from '@/lib/format-date';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { CustomerCardPin } from './customer-card-pin';

type CustomerCardEditorProps = {
  distributorId: string;
  actor: OfficeActor;
  canWrite: boolean;
  /** The card to edit, or null to create the card of `phone`. */
  card: CustomerCard | null;
  phone: string;
  /** Since when the card has no orders, when that is more than a year (legal §3b); else null. */
  expiredSince: Date | null;
  onSaved: () => void;
  onClose: () => void;
};

const emptyForm = (phone: string): CustomerCardForm => ({
  phone,
  name: '',
  addressLine: '',
  reference: '',
  point: null,
});

/**
 * The card of one phone, as the office edits it: name, address, reference and the pin, placed
 * with the search or on the map (never "Usar mi ubicación": the office is not at that door).
 * The phone is the card itself: it does not change here.
 */
export function CustomerCardEditor(props: CustomerCardEditorProps) {
  const { distributorId, actor, canWrite, card, phone, expiredSince, onSaved, onClose } = props;
  const [form, setForm] = useState(() => (card ? formOfCard(card) : emptyForm(phone)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const formId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  const change = (patch: Partial<CustomerCardForm>) => setForm((now) => ({ ...now, ...patch }));
  const field = (key: 'name' | 'addressLine' | 'reference') => ({
    name: key,
    value: form[key],
    disabled: !canWrite,
    error: errors[key],
    onChange: (event: { target: { value: string } }) => change({ [key]: event.target.value }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canWrite || !isOnline) return;
    void run(async () => {
      setProblem(null);
      try {
        await saveCard(distributorId, actor, form);
        toast.success(BOOK_COPY.saved);
        onSaved();
      } catch (error) {
        setErrors(fieldMessagesOf(error));
        if (!(error instanceof InvalidInputError)) setProblem(describeTenancyError(error));
      }
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-extrabold outline-none">
          {card ? (card.name ?? BOOK_COPY.noName) : BOOK_COPY.create}
        </h2>
        <p className="font-semibold tabular-nums">{formatPhone(form.phone)}</p>
      </div>
      {!canWrite && <InlineAlert tone="danger">{BOOK_COPY.readOnly}</InlineAlert>}
      {expiredSince && (
        <InlineAlert tone="warning">
          {BOOK_COPY.expired(formatDate(expiredSince, DEFAULT_TIMEZONE))}
        </InlineAlert>
      )}
      <p className="text-sm text-muted-foreground">{BOOK_COPY.fieldsNotice}</p>
      {/* The search of the pin is a form of its own: only the fields are this one. */}
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextField label="Nombre" maxLength={CUSTOMER_NAME_MAX_LENGTH} {...field('name')} />
        <TextField
          label="Dirección (opcional)"
          maxLength={CUSTOMER_ADDRESS_MAX_LENGTH}
          hint="Calle, número y distrito."
          {...field('addressLine')}
        />
        <TextField
          label="Referencia (opcional)"
          maxLength={CUSTOMER_REFERENCE_MAX_LENGTH}
          hint="Por ejemplo: portón verde, frente al parque."
          {...field('reference')}
        />
      </form>
      <CustomerCardPin
        point={form.point}
        typedAddress={form.addressLine}
        canWrite={canWrite}
        error={errors.point}
        onChange={(point) => change({ point })}
      />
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
    </div>
  );
}
