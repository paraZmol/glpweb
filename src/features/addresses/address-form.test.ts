import { describe, expect, it } from 'vitest';
import { EMPTY_ADDRESS_FORM, validateAddressForm } from './address-form';

const FILLED = {
  label: ' Casa ',
  addressLine: 'Av. Ejemplo 123, Lima',
  reference: '',
  point: { lat: -12.04641234567, lng: -77.04281234567 },
};

// PLAN 4.1: what the form checks before it asks the repository.
describe('validateAddressForm', () => {
  it('accepts a complete address and keeps the pin to six decimals', () => {
    const checked = validateAddressForm(FILLED);

    expect(checked.ok && checked.input.location).toEqual({ lat: -12.046412, lng: -77.042812 });
  });

  it('asks for the name, the address and the pin, each with its own message', () => {
    const checked = validateAddressForm(EMPTY_ADDRESS_FORM);

    expect(checked).toEqual({
      ok: false,
      errors: {
        label: 'Ponle un nombre, por ejemplo "Casa" o "Trabajo".',
        addressLine: 'Escribe la dirección: calle, número y distrito.',
        location: 'Marca el punto de entrega en el mapa.',
      },
    });
  });

  it('refuses text past the limits of the rules', () => {
    const checked = validateAddressForm({
      ...FILLED,
      label: 'x'.repeat(41),
      reference: 'y'.repeat(161),
    });

    expect(!checked.ok && Object.keys(checked.errors).sort()).toEqual(['label', 'reference']);
  });

  it('refuses a pin outside the globe', () => {
    const checked = validateAddressForm({ ...FILLED, point: { lat: 95, lng: 0 } });

    expect(!checked.ok && checked.errors.location).toBeDefined();
  });
});
