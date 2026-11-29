import type { ContactDetails } from '../../domain/orders/contact';
import { normalizePeruvianMobile } from '../../domain/tenancy/contact';
import type { Address } from '../../domain/tenancy/types';
import { type ProfileErrors, validateProfile } from '../auth/auth-forms';

const MISSING_PHONE = 'Escribe tu celular: la distribuidora lo usa para coordinar la entrega.';

export type ContactCheck =
  | { ok: true; contact: ContactDetails }
  | { ok: false; errors: ProfileErrors };

/**
 * Who receives the order and where, as the repository takes it: the name and the mobile number
 * checked with the rules of the profile (the phone is required here), and the address the person
 * chose, copied as it is now. Whatever is wrong comes back by field.
 */
export function prepareContact(
  form: { name: string; phone: string },
  address: Address,
): ContactCheck {
  const errors = validateProfile({ displayName: form.name, phone: form.phone });
  if (form.phone.trim() === '') errors.phone = MISSING_PHONE;
  if (errors.displayName || errors.phone) return { ok: false, errors };
  return {
    ok: true,
    contact: {
      customerName: form.name.trim(),
      customerPhone: normalizePeruvianMobile(form.phone),
      address: {
        point: address.location,
        line: address.addressLine,
        reference: address.reference === '' ? null : address.reference,
      },
    },
  };
}
