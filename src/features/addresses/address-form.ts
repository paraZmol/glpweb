import type { GeoPoint } from '../../domain/geo/distance';
import { prepareAddress } from '../../domain/tenancy/account-input';
import {
  ADDRESS_LABEL_MAX_LENGTH,
  ADDRESS_LINE_MAX_LENGTH,
  ADDRESS_REFERENCE_MAX_LENGTH,
} from '../../domain/tenancy/constants';
import { InvalidInputError } from '../../domain/tenancy/errors';
import type { Address } from '../../domain/tenancy/types';
import type { FormErrors } from '../auth/auth-forms';
import { describeFieldIssue } from '../tenancy/tenancy-messages';

export interface AddressForm {
  label: string;
  addressLine: string;
  reference: string;
  /** Null until the person places the pin. */
  point: GeoPoint | null;
}

export type AddressErrors = FormErrors<'label' | 'addressLine' | 'reference' | 'location'>;

export const EMPTY_ADDRESS_FORM: AddressForm = {
  label: '',
  addressLine: '',
  reference: '',
  point: null,
};

export const formOfAddress = (address: Address): AddressForm => ({
  label: address.label,
  addressLine: address.addressLine,
  reference: address.reference,
  point: address.location,
});

const MESSAGES: Record<string, string> = {
  'label:required': 'Ponle un nombre, por ejemplo "Casa" o "Trabajo".',
  'label:tooLong': `El nombre admite hasta ${ADDRESS_LABEL_MAX_LENGTH} caracteres.`,
  'addressLine:required': 'Escribe la dirección: calle, número y distrito.',
  'addressLine:tooLong': `La dirección admite hasta ${ADDRESS_LINE_MAX_LENGTH} caracteres.`,
  'reference:tooLong': `La referencia admite hasta ${ADDRESS_REFERENCE_MAX_LENGTH} caracteres.`,
  'location:invalid': 'Marca el punto de entrega en el mapa.',
};

/** Coordinates kept to about a tenth of a metre: more digits are only noise from the GPS. */
const POINT_DECIMALS = 6;
const roundCoordinate = (value: number) => Number(value.toFixed(POINT_DECIMALS));

/** What goes to the repository, or the message of every field that cannot be saved yet. */
export function validateAddressForm(
  form: AddressForm,
):
  { ok: true; input: Parameters<typeof prepareAddress>[0] } | { ok: false; errors: AddressErrors } {
  const point = form.point && {
    lat: roundCoordinate(form.point.lat),
    lng: roundCoordinate(form.point.lng),
  };
  const input = {
    label: form.label,
    addressLine: form.addressLine,
    reference: form.reference,
    location: point ?? { lat: Number.NaN, lng: Number.NaN },
  };
  const prepared = prepareAddress(input);
  if (prepared.ok) return { ok: true, input };
  return {
    ok: false,
    errors: Object.fromEntries(
      prepared.issues.map((issue) => [
        issue.field,
        MESSAGES[`${issue.field}:${issue.code}`] ?? describeFieldIssue(issue),
      ]),
    ),
  };
}

/** Field messages after the repository rejected the input (the form already checked it). */
export function addressErrorsOf(error: unknown): AddressErrors {
  if (!(error instanceof InvalidInputError)) return {};
  return Object.fromEntries(
    error.issues.map((issue) => [
      issue.field,
      MESSAGES[`${issue.field}:${issue.code}`] ?? describeFieldIssue(issue),
    ]),
  );
}
