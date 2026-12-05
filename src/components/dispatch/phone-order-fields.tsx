import type { RefObject } from 'react';
import { TextField } from '@/components/common/text-field';
import {
  ADDRESS_LINE_MAX_LENGTH,
  ADDRESS_REFERENCE_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
} from '@/domain/tenancy/constants';
import { PhoneOrderInformed } from './phone-order-notices';
import type { PhoneOrderErrors, PhoneOrderForm } from '@/features/orders/phone-order-form';

type PhoneOrderFieldsProps = {
  form: PhoneOrderForm;
  errors: PhoneOrderErrors;
  change: (patch: Partial<PhoneOrderForm>) => void;
  /** The name is where the keyboard starts: the call is on. */
  nameRef: RefObject<HTMLInputElement | null>;
};

/** Who calls and where to: name, mobile, address and its reference. */
export function PhoneOrderFields({ form, errors, change, nameRef }: PhoneOrderFieldsProps) {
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
          onChange={(event) => change({ phone: event.target.value })}
          error={errors.phone}
          hint="Nueve dígitos, empieza con 9."
        />
      </div>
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
    </>
  );
}
