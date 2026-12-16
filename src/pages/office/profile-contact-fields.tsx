import type { ReactNode } from 'react';
import { TextField } from '@/components/common/text-field';
import {
  COMPLAINTS_BOOK_URL_MAX_LENGTH,
  DISTRIBUTOR_NAME_MAX_LENGTH,
} from '@/domain/tenancy/constants';
import type {
  IdentityInput,
  ProfileEditErrors,
  ProfileEditForm,
} from '@/features/tenancy/profile-edit';
import { Group } from './profile-group';
import type { SetProfileField } from './profile-fields';

const PHONE_FIELD = { type: 'tel', inputMode: 'numeric', autoComplete: 'off' } as const;

/** docs/legal/avisos-pedidos.md §9.1, under the field, as written there. */
export const YAPE_PLIN_HINT =
  'Lo verá tu repartidor al cobrar y tus clientes en su pedido. Es parte de tu ficha pública: pon el número de tu negocio, no uno personal. Hornilla no comprueba que sea tuyo ni que los pagos lleguen.';

type ProfileContactFieldsProps = {
  form: ProfileEditForm;
  errors: ProfileEditErrors;
  set: SetProfileField;
  /** The notice of what an edit of that field costs, when it is the one to say it under. */
  noticeUnder: (field: IdentityInput) => ReactNode;
  disabled: boolean;
};

/**
 * Who the distributor is and how to reach it and pay it (PLAN 2.11, 5.4): changing any of these
 * but the complaints book sends an approved listing back to review.
 */
export function ProfileContactFields(props: ProfileContactFieldsProps) {
  const { form, errors, set, noticeUnder, disabled } = props;
  return (
    <Group title="Nombre y contacto" disabled={disabled}>
      <TextField
        label="Nombre de la distribuidora"
        name="name"
        autoComplete="organization"
        maxLength={DISTRIBUTOR_NAME_MAX_LENGTH}
        value={form.name}
        onChange={(event) => set('name', event.target.value)}
        error={errors.name}
      />
      {noticeUnder('name')}
      <TextField
        {...PHONE_FIELD}
        label="Teléfono del negocio"
        name="contactPhone"
        value={form.contactPhone}
        onChange={(event) => set('contactPhone', event.target.value)}
        error={errors.contactPhone}
        hint="Celular de 9 dígitos. Es público."
      />
      {noticeUnder('contactPhone')}
      <TextField
        {...PHONE_FIELD}
        label="WhatsApp del negocio"
        name="whatsapp"
        value={form.whatsapp}
        onChange={(event) => set('whatsapp', event.target.value)}
        error={errors.whatsapp}
        hint="Celular de 9 dígitos. Es público."
      />
      {noticeUnder('whatsapp')}
      <TextField
        {...PHONE_FIELD}
        label="Número de Yape o Plin (opcional)"
        name="yapePlinPhone"
        value={form.yapePlinPhone}
        onChange={(event) => set('yapePlinPhone', event.target.value)}
        error={errors.yapePlinPhone}
        hint={YAPE_PLIN_HINT}
      />
      {noticeUnder('yapePlinPhone')}
      <TextField
        label="Libro de Reclamaciones virtual (opcional)"
        name="complaintsBookUrl"
        type="url"
        inputMode="url"
        autoComplete="off"
        maxLength={COMPLAINTS_BOOK_URL_MAX_LENGTH}
        value={form.complaintsBookUrl}
        onChange={(event) => set('complaintsBookUrl', event.target.value)}
        error={errors.complaintsBookUrl}
        hint="Todo negocio debe tener Libro de Reclamaciones, físico o virtual. Si tienes uno virtual, pega su enlace completo, con https://. Tu página lo muestra; cambiarlo no la vuelve a revisión."
      />
    </Group>
  );
}
