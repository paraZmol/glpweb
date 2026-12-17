import { InlineAlert } from '@/components/common/inline-alert';
import { TextField } from '@/components/common/text-field';
import { BrandColorField } from '@/components/founding/brand-color-field';
import { BrandPreview } from '@/components/founding/brand-preview';
import { RadiusStepper } from '@/components/founding/radius-stepper';
import { ADDRESS_LINE_MAX_LENGTH } from '@/domain/tenancy/constants';
import {
  type IdentityInput,
  type ProfileEditErrors,
  type ProfileEditForm,
  toggleDay,
} from '@/features/tenancy/profile-edit';
import { ProfileContactFields } from './profile-contact-fields';
import { Group } from './profile-group';
import { ScheduleFields } from './schedule-fields';

export type SetProfileField = <Field extends keyof ProfileEditForm>(
  field: Field,
  value: ProfileEditForm[Field],
) => void;

type ProfileFieldsProps = {
  form: ProfileEditForm;
  errors: ProfileEditErrors;
  set: SetProfileField;
  /** What changing the name, a phone or the address costs; null while none of them differs. */
  identityNotice: string | null;
  /** The field it is said under: the one being edited, so it is read where the eyes are. */
  noticeAt: IdentityInput | null;
  /** Read-only distributor: every field shows what is stored (or was typed) and takes nothing. */
  disabled: boolean;
};

/**
 * The fields of the public profile an owner may edit (PLAN 2.11), in three subjects: who it is
 * (changing it sends the listing back to review), where and when it delivers, and its colour.
 */
export function ProfileFields(props: ProfileFieldsProps) {
  const { form, errors, set, identityNotice, noticeAt, disabled } = props;
  const noticeUnder = (field: IdentityInput) =>
    identityNotice !== null && noticeAt === field ? (
      <InlineAlert tone="info">{identityNotice}</InlineAlert>
    ) : null;
  return (
    <>
      <ProfileContactFields
        form={form}
        errors={errors}
        set={set}
        noticeUnder={noticeUnder}
        disabled={disabled}
      />
      <Group title="Dónde y cuándo atiendes" disabled={disabled}>
        <TextField
          label="Dirección de la planta"
          name="addressLine"
          autoComplete="off"
          maxLength={ADDRESS_LINE_MAX_LENGTH}
          value={form.addressLine}
          onChange={(event) => set('addressLine', event.target.value)}
          error={errors.addressLine}
          hint="Es pública. La ubicación en el mapa se podrá mover cuando llegue el mapa."
        />
        {noticeUnder('addressLine')}
        <RadiusStepper
          value={form.coverageRadiusKm}
          onChange={(radiusKm) => set('coverageRadiusKm', radiusKm)}
          error={errors.coverageRadiusKm}
        />
        <ScheduleFields
          days={form.days}
          opensAt={form.opensAt}
          closesAt={form.closesAt}
          error={errors.schedule}
          onToggleDay={(day) => set('days', toggleDay(form.days, day))}
          onChangeTime={(field, value) => set(field, value)}
        />
      </Group>
      <Group title="Color" disabled={disabled}>
        <BrandColorField
          color={form.brandColor}
          error={errors.brandColor}
          onChange={(color) => set('brandColor', color)}
        />
        <BrandPreview color={form.brandColor} name={form.name} className="lg:hidden" />
      </Group>
    </>
  );
}
