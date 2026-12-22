import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { TextField } from '@/components/common/text-field';
import {
  CUSTOMER_ADDRESS_MAX_LENGTH,
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerCard,
  type CustomerCardForm,
  formOfCard,
} from '@/domain/customers/customer-book';
import { InvalidInputError } from '@/domain/tenancy/errors';
import type { OfficeActor } from '@/features/customers/block-actions';
import { saveCard } from '@/features/customers/book-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { describeTenancyError, fieldMessagesOf } from '@/features/tenancy/tenancy-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useFocusFirstInvalid } from '@/lib/use-focus-first-invalid';
import { useOnlineStatus } from '@/lib/use-online-status';
import { PhoneOrderSaveToBook } from '@/components/dispatch/phone-order-save-to-book';
import { cardFormMissesOf } from './card-form-misses';
import { CustomerCardEditorActions } from './customer-card-editor-actions';
import { CustomerCardEditorHead } from './customer-card-editor-head';
import { CustomerCardPin } from './customer-card-pin';
import { useCardConsent } from './use-card-consent';

type CustomerCardEditorProps = {
  distributorId: string;
  distributorName: string;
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
  const { distributorName } = props;
  const [form, setForm] = useState(() => (card ? formOfCard(card) : emptyForm(phone)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const consent = useCardConsent();
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const formId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  // Every miss of an attempt is said at once; the focus and the screen go to the first one.
  useFocusFirstInvalid(rootRef, errors);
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
    const misses = cardFormMissesOf(form, !card && consent.isMissing());
    if (misses) return setErrors(misses);
    void run(async () => {
      setProblem(null);
      try {
        await saveCard(distributorId, actor, form, card);
        toast.success(BOOK_COPY.saved);
        onSaved();
      } catch (error) {
        setErrors(fieldMessagesOf(error));
        if (!(error instanceof InvalidInputError)) setProblem(describeTenancyError(error));
      }
    });
  };

  return (
    <div ref={rootRef} className="flex flex-col gap-5">
      <CustomerCardEditorHead
        title={card ? (card.name ?? BOOK_COPY.noName) : BOOK_COPY.create}
        phone={form.phone}
        canWrite={canWrite}
        expiredSince={expiredSince}
        headingRef={headingRef}
      />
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
      {/* A new card: the person must have said yes to the script of legal §3b first. */}
      {canWrite && !card && (
        <PhoneOrderSaveToBook
          checked={consent.checked}
          distributorName={distributorName}
          withOrder={false}
          error={consent.error}
          onChange={consent.onChange}
        />
      )}
      <CustomerCardEditorActions
        formId={formId}
        canWrite={canWrite}
        isOnline={isOnline}
        isRunning={isRunning}
        problem={problem}
        onClose={onClose}
      />
    </div>
  );
}
