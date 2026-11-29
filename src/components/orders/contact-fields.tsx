import { TextField } from '@/components/common/text-field';
import { DISPLAY_NAME_MAX_LENGTH } from '@/domain/tenancy/constants';
import type { ProfileErrors } from '@/features/auth/auth-forms';

export interface ContactForm {
  name: string;
  phone: string;
}

type ContactFieldsProps = {
  value: ContactForm;
  errors: ProfileErrors;
  onChange: (value: ContactForm) => void;
};

/** Who receives the order: the name and the mobile number the person already gave, to confirm. */
export function ContactFields({ value, errors, onChange }: ContactFieldsProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <TextField
        label="Nombre de quien recibe"
        name="customerName"
        autoComplete="name"
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
        error={errors.displayName}
      />
      <TextField
        label="Celular"
        name="customerPhone"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={value.phone}
        onChange={(event) => onChange({ ...value, phone: event.target.value })}
        error={errors.phone}
        hint="Nueve dígitos, empieza con 9."
      />
    </div>
  );
}
