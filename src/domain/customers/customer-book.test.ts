// PLAN 4.9: the distributor's book of customers.
import { describe, expect, it } from 'vitest';
import {
  canKeepCustomerBook,
  cardOfContact,
  CUSTOMER_ADDRESS_MAX_LENGTH,
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerCard,
  type CustomerCardForm,
  customerIdOf,
  doorPointRefusal,
  type DoorPointAttempt,
  formOfCard,
  isCustomerId,
  pointChangeOf,
  prepareCustomerCard,
  readsCustomerCard,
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
};

const AT_THE_DOOR: DoorPointAttempt = {
  driverUid: 'driver-a',
  role: 'driver',
  writable: true,
  carried: { order: { driverUid: 'driver-a', status: 'arrived' }, contactPhone: '900000071' },
  phone: '900000071',
  point: DOOR,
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

describe('cardOfContact', () => {
  it('copies the contact of a phone order', () => {
    const contact = {
      customerName: 'C. Persona',
      customerPhone: '900000071',
      address: { point: DOOR, line: 'Calle Uno 123', reference: 'Portón azul' },
    };
    expect(cardOfContact(contact)).toEqual({
      phone: '900000071',
      name: 'C. Persona',
      addressLine: 'Calle Uno 123',
      reference: 'Portón azul',
      point: DOOR,
    });
  });
});

describe('canKeepCustomerBook', () => {
  it('lets the owner and the dispatcher, never the driver', () => {
    expect(canKeepCustomerBook('owner')).toBe(true);
    expect(canKeepCustomerBook('dispatcher')).toBe(true);
    expect(canKeepCustomerBook('driver')).toBe(false);
  });
});

describe('readsCustomerCard', () => {
  const driver = { uid: 'driver-a', role: 'driver' } as const;
  const carried = (status: 'assigned' | 'arrived' | 'delivered', driverUid = 'driver-a') => ({
    order: { driverUid, status },
    contactPhone: '900000071',
  });

  it('lets the office read any card', () => {
    expect(readsCustomerCard({ uid: 'owner-a', role: 'owner' }, '900000071', null)).toBe(true);
  });

  it('lets a driver read the card of the phone of the order it carries', () => {
    expect(readsCustomerCard(driver, '900000071', carried('assigned'))).toBe(true);
    expect(readsCustomerCard(driver, '900000071', carried('arrived'))).toBe(true);
  });

  it('refuses a driver once delivered, with the order of another, another phone or none', () => {
    expect(readsCustomerCard(driver, '900000071', carried('delivered'))).toBe(false);
    expect(readsCustomerCard(driver, '900000071', carried('arrived', 'driver-a2'))).toBe(false);
    expect(readsCustomerCard(driver, '900000072', carried('arrived'))).toBe(false);
    expect(readsCustomerCard(driver, '900000071', null)).toBe(false);
  });
});

describe('doorPointRefusal', () => {
  it('lets the driver at the door of the order it carries save the point', () => {
    expect(doorPointRefusal(AT_THE_DOOR)).toBeNull();
  });

  it.each([
    ['notAllowed', { role: 'dispatcher' }],
    ['readOnly', { writable: false }],
    ['notYourOrder', { carried: null }],
    [
      'notYourOrder',
      {
        carried: {
          order: { driverUid: 'driver-a2', status: 'arrived' },
          contactPhone: '900000071',
        },
      },
    ],
    [
      'notArrived',
      {
        carried: {
          order: { driverUid: 'driver-a', status: 'onTheWay' },
          contactPhone: '900000071',
        },
      },
    ],
    ['otherPhone', { phone: '900000072' }],
    ['invalidPoint', { point: { lat: 0, lng: 181 } }],
  ] as const)('refuses with %s', (reason, change) => {
    expect(doorPointRefusal({ ...AT_THE_DOOR, ...change })).toBe(reason);
  });
});
