import { type FormEvent, useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FormStatus } from '@/components/account/form-parts';
import { Button } from '@/components/common/button';
import { TextField } from '@/components/common/text-field';
import { PinPicker } from '@/components/map/pin-picker';
import type { GeoPoint } from '@/domain/geo/distance';
import {
  ADDRESS_LABEL_MAX_LENGTH,
  ADDRESS_LINE_MAX_LENGTH,
  ADDRESS_REFERENCE_MAX_LENGTH,
} from '@/domain/tenancy/constants';
import type { Address } from '@/domain/tenancy/types';
import {
  type AddressErrors,
  addressErrorsOf,
  EMPTY_ADDRESS_FORM,
  formOfAddress,
  validateAddressForm,
} from '@/features/addresses/address-form';
import { addAddress, editAddress } from '@/features/auth/auth-actions';
import { describeTenancyError } from '@/features/tenancy/tenancy-messages';
import { useAsyncAction } from '@/lib/use-async-action';
import { useFocusFirstInvalid } from '@/lib/use-focus-first-invalid';
import { useOnlineStatus } from '@/lib/use-online-status';

const FORM_ID = 'address-form';
const OFFLINE_TEXT = 'Sin conexión: para guardar la dirección necesitas internet.';

type AddressFormPanelProps = {
  uid: string;
  /** The address being edited, or null for a new one. */
  address: Address | null;
  onSaved: (message: string) => void;
  onCancel: () => void;
};

/** Label, address, reference and pin of one address (PLAN 4.1). */
export function AddressFormPanel({ uid, address, onSaved, onCancel }: AddressFormPanelProps) {
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(address ? formOfAddress(address) : EMPTY_ADDRESS_FORM);
  const [errors, setErrors] = useState<AddressErrors>({});
  useFocusFirstInvalid(formRef, errors);

  // A search result also offers its text as the address, unless the person already wrote one.
  const place = useCallback((point: GeoPoint, label?: string) => {
    setForm((current) => ({
      ...current,
      point,
      addressLine: label && current.addressLine.trim() === '' ? label : current.addressLine,
    }));
    setErrors((current) => ({ ...current, location: undefined }));
  }, []);
  const set = (field: 'label' | 'addressLine' | 'reference') => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const checked = validateAddressForm(form);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok || !isOnline) return;
    void run(async () => {
      try {
        if (address) await editAddress(uid, address.id, checked.input);
        else await addAddress(uid, checked.input);
        onSaved(address ? 'Guardamos los cambios.' : 'Guardamos la dirección.');
      } catch (error) {
        const fields = addressErrorsOf(error);
        setErrors(Object.keys(fields).length > 0 ? fields : { form: describeTenancyError(error) });
        if (Object.keys(fields).length === 0) toast.error(describeTenancyError(error));
      }
    });
  };

  // The search and the coordinates are forms of their own: a form cannot hold another one, so
  // the fields are the form and the buttons that save it, below the picker, point at it by id.
  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-xl font-bold">{address ? 'Editar dirección' : 'Nueva dirección'}</h2>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-8">
        <form
          id={FORM_ID}
          ref={formRef}
          noValidate
          onSubmit={submit}
          className="flex flex-col gap-5"
        >
          <TextField
            label="Nombre"
            name="label"
            maxLength={ADDRESS_LABEL_MAX_LENGTH}
            placeholder="Casa, Trabajo…"
            value={form.label}
            onChange={(event) => set('label')(event.target.value)}
            error={errors.label}
          />
          <TextField
            label="Dirección"
            name="addressLine"
            autoComplete="street-address"
            maxLength={ADDRESS_LINE_MAX_LENGTH}
            value={form.addressLine}
            onChange={(event) => set('addressLine')(event.target.value)}
            error={errors.addressLine}
            hint="Calle, número y distrito, como la daría quien reparte."
          />
          <TextField
            label="Referencia (opcional)"
            name="reference"
            maxLength={ADDRESS_REFERENCE_MAX_LENGTH}
            value={form.reference}
            onChange={(event) => set('reference')(event.target.value)}
            error={errors.reference}
            hint="Por ejemplo: portón verde, frente al parque."
          />
        </form>
        <PinPicker point={form.point} onChange={place} error={errors.location} />
      </div>
      <FormStatus error={errors.form} isOnline={isOnline} offlineText={OFFLINE_TEXT} />
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          form={FORM_ID}
          loading={isRunning}
          loadingLabel="Guardando…"
          disabled={!isOnline}
        >
          Guardar dirección
        </Button>
        <Button type="button" variant="line" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
