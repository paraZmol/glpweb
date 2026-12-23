// PLAN 4.9: the distributor's book of customers.
import { describe, expect, it } from 'vitest';
import {
  bookCardOfPhoneOrder,
  canKeepCustomerBook,
  expiredSinceOf,
  CARD_RETENTION_MONTHS,
  CUSTOMER_ADDRESS_MAX_LENGTH,
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerCard,
  type CustomerCardForm,
  customerIdOf,
  formOfCard,
  isCustomerId,
  isPinMovedFrom,
  pointChangeOf,
  prepareCustomerCard,
} from './customer-book';

const DOOR = { lat: -12.055, lng: -77.0428 };

const FORM: CustomerCardForm = {
  phone: ' +51 900 000 071 ',
  name: '  C. Persona ',
  addressLine: ' Calle Uno 123 ',
  reference: '',
  point: null,
};

const CARD: CustomerCard = {
  id: '900000071',
  phone: '900000071',
  name: 'C. Persona',
  addressLine: 'Calle Uno 123',
  reference: null,
  point: DOOR,
  pointBy: 'driver-a',
  pointAt: new Date('2026-12-01T15:00:00Z'),
  updatedBy: 'dispatcher-a',
  updatedAt: new Date('2026-12-01T14:00:00Z'),
  consentBy: 'dispatcher-a',
  consentAt: new Date('2026-11-01T14:00:00Z'),
  lastOrderAt: new Date('2026-12-01T14:00:00Z'),
};

describe('customerIdOf', () => {
  it.each([
    ['900000071', '900000071'],
    ['+51 900 000 071', '900000071'],
    ['(51) 900-000-071', '900000071'],
    ['0051900000071', '900000071'],
    ['  900.000.071 ', '900000071'],
  ])('reads %j as the card %j', (raw, id) => {
    expect(customerIdOf(raw)).toBe(id);
  });

  it.each(['', '90000007', '9000000710', '100000071', 'abcdefghi'])('has no card for %j', (raw) => {
    expect(customerIdOf(raw)).toBeNull();
  });
});

describe('isCustomerId', () => {
  it('takes only the normalized phone', () => {
    expect(isCustomerId('900000071')).toBe(true);
    expect(isCustomerId('+51900000071')).toBe(false);
    expect(isCustomerId('90000007')).toBe(false);
  });
});

describe('prepareCustomerCard', () => {
  it('trims, normalizes the phone and reads empty optional texts as none', () => {
    expect(prepareCustomerCard(FORM)).toEqual({
      ok: true,
      value: {
        phone: '900000071',
        name: 'C. Persona',
        addressLine: 'Calle Uno 123',
        reference: null,
        point: null,
      },
    });
  });

  it('keeps the point', () => {
    const prepared = prepareCustomerCard({ ...FORM, point: DOOR });
    expect(prepared.ok && prepared.value.point).toEqual(DOOR);
  });

  it.each([
    ['name', CUSTOMER_NAME_MAX_LENGTH],
    ['addressLine', CUSTOMER_ADDRESS_MAX_LENGTH],
    ['reference', CUSTOMER_REFERENCE_MAX_LENGTH],
  ] as const)('takes %s up to %i characters and refuses one more', (field, max) => {
    expect(prepareCustomerCard({ ...FORM, [field]: 'ñ'.repeat(max) }).ok).toBe(true);
    expect(prepareCustomerCard({ ...FORM, [field]: 'ñ'.repeat(max + 1) })).toEqual({
      ok: false,
      issues: [{ field, code: 'tooLong' }],
    });
  });

  it('demands a name and a mobile phone', () => {
    expect(prepareCustomerCard({ ...FORM, name: '  ', phone: '12345' })).toEqual({
      ok: false,
      issues: [
        { field: 'phone', code: 'invalid' },
        { field: 'name', code: 'required' },
      ],
    });
  });

  it.each(['name', 'addressLine', 'reference'] as const)(
    'refuses invisible or punctuation-only text in %s',
    (field) => {
      expect(prepareCustomerCard({ ...FORM, [field]: 'a\u200bb' }).ok).toBe(false);
      expect(prepareCustomerCard({ ...FORM, [field]: '...' }).ok).toBe(false);
    },
  );

  it('refuses a point off the globe', () => {
    expect(prepareCustomerCard({ ...FORM, point: { lat: 91, lng: 0 } })).toEqual({
      ok: false,
      issues: [{ field: 'point', code: 'invalid' }],
    });
  });
});

describe('formOfCard', () => {
  it('opens a card a driver created with empty texts', () => {
    const fromDoor = { ...CARD, name: null, addressLine: null, updatedBy: null, updatedAt: null };
    expect(formOfCard(fromDoor)).toEqual({
      phone: '900000071',
      name: '',
      addressLine: '',
      reference: '',
      point: DOOR,
    });
  });
});

describe('pointChangeOf', () => {
  it('keeps a point that does not move, signature included', () => {
    expect(pointChangeOf(CARD, { ...DOOR })).toBe('keep');
    expect(pointChangeOf(null, null)).toBe('keep');
    expect(pointChangeOf({ ...CARD, point: null }, null)).toBe('keep');
  });

  it('stamps a new or moved point and clears a removed one', () => {
    expect(pointChangeOf(null, DOOR)).toBe('stamp');
    expect(pointChangeOf(CARD, { lat: DOOR.lat, lng: -77.05 })).toBe('stamp');
    expect(pointChangeOf(CARD, null)).toBe('clear');
  });
});

describe('bookCardOfPhoneOrder', () => {
  const MOVED = { lat: -12.06, lng: -77.05 };
  const CONTACT = {
    customerName: 'C. Persona Dos',
    customerPhone: '900000071',
    address: { point: MOVED, line: 'Calle Dos 456', reference: 'Portón azul' },
  };

  it('takes the texts and the pin of the order for a phone with no card', () => {
    expect(bookCardOfPhoneOrder(CONTACT, null, false)).toEqual({
      phone: '900000071',
      name: 'C. Persona Dos',
      addressLine: 'Calle Dos 456',
      reference: 'Portón azul',
      point: MOVED,
    });
  });

  it('keeps the point of a card unless the office moved the pin on purpose', () => {
    expect(bookCardOfPhoneOrder(CONTACT, CARD, false).point).toEqual(DOOR);
    expect(bookCardOfPhoneOrder(CONTACT, CARD, true).point).toEqual(MOVED);
  });

  it('gives a card with no point the pin of the order', () => {
    expect(bookCardOfPhoneOrder(CONTACT, { ...CARD, point: null }, false).point).toEqual(MOVED);
  });

  it('leaves the stored point untouched, signature included, when it keeps it', () => {
    expect(pointChangeOf(CARD, bookCardOfPhoneOrder(CONTACT, CARD, false).point)).toBe('keep');
  });
});

describe('isPinMovedFrom', () => {
  it('says the office moved the pin when it differs from the card or the card had none', () => {
    expect(isPinMovedFrom(DOOR, { ...DOOR })).toBe(false);
    expect(isPinMovedFrom(DOOR, { lat: DOOR.lat, lng: -77.05 })).toBe(true);
    expect(isPinMovedFrom(null, DOOR)).toBe(true);
  });
});

describe('expiredSinceOf', () => {
  const lastOrderAt = new Date('2026-01-31T12:00:00Z');

  it(`expires ${CARD_RETENTION_MONTHS} calendar months after the last order, not before`, () => {
    const card = { lastOrderAt, updatedAt: null };
    expect(expiredSinceOf(card, new Date('2027-01-31T11:59:59Z'))).toBeNull();
    expect(expiredSinceOf(card, new Date('2027-01-31T12:00:00Z'))).toEqual(lastOrderAt);
  });

  it('counts from the last edit on a card older than lastOrderAt, and never judges no date', () => {
    const now = new Date('2027-02-01T00:00:00Z');
    expect(expiredSinceOf({ lastOrderAt: null, updatedAt: lastOrderAt }, now)).toEqual(lastOrderAt);
    expect(expiredSinceOf({ lastOrderAt: null, updatedAt: null }, now)).toBeNull();
  });

  it('is renewed by a later order', () => {
    const card = { lastOrderAt: new Date('2026-12-01T12:00:00Z'), updatedAt: lastOrderAt };
    expect(expiredSinceOf(card, new Date('2027-02-01T00:00:00Z'))).toBeNull();
  });
});

describe('canKeepCustomerBook', () => {
  it('lets the owner and the dispatcher, never the driver', () => {
    expect(canKeepCustomerBook('owner')).toBe(true);
    expect(canKeepCustomerBook('dispatcher')).toBe(true);
    expect(canKeepCustomerBook('driver')).toBe(false);
  });
});

describe('the name on a card (PLAN 4.9, edges)', () => {
  it.each(['Ñandú Peña', 'Z. José Núñez 🔥', "O'Brien"])('takes %j', (name) => {
    expect(prepareCustomerCard({ ...FORM, name }).ok).toBe(true);
  });

  it.each(['🔥', '🔥🔥 ', '...', '\u200b'])('refuses %j, which names nobody', (name) => {
    expect(prepareCustomerCard({ ...FORM, name }).ok).toBe(false);
  });
});
