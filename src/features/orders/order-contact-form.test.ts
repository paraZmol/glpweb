import { describe, expect, it } from 'vitest';
import type { Address } from '../../domain/tenancy/types';
import { prepareContact } from './order-contact-form';

const ADDRESS: Address = {
  id: 'a0',
  label: 'Casa',
  addressLine: 'Calle Uno 123',
  reference: '',
  location: { lat: -12.04, lng: -77.04 },
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

describe('prepareContact', () => {
  it('copies the address and cleans the name and the phone', () => {
    const result = prepareContact({ name: '  Z. Prueba ', phone: '900 000 001' }, ADDRESS);
    expect(result).toEqual({
      ok: true,
      contact: {
        customerName: 'Z. Prueba',
        customerPhone: '900000001',
        address: { point: ADDRESS.location, line: 'Calle Uno 123', reference: null },
      },
    });
  });

  it('keeps a reference when there is one', () => {
    const result = prepareContact(
      { name: 'Z', phone: '900000001' },
      { ...ADDRESS, reference: 'Portón verde' },
    );
    expect(result.ok && result.contact.address.reference).toBe('Portón verde');
  });

  it('says what is missing, by field', () => {
    const result = prepareContact({ name: '', phone: '' }, ADDRESS);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.displayName).toBe('Escribe tu nombre.');
    expect(result.errors.phone).toMatch(/Escribe tu celular/);
  });

  it('refuses a phone that is not a Peruvian mobile', () => {
    const result = prepareContact({ name: 'Z', phone: '12345' }, ADDRESS);
    expect(result.ok).toBe(false);
  });
});
