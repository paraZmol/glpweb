import { describe, expect, it } from 'vitest';
import type { CustomerCard } from '../../domain/customers/customer-book';
import { cardLabel, cardReplacesTyped, isCardInForm, replacedFields } from './phone-order-book';
import { EMPTY_PHONE_ORDER } from './phone-order-form';

// PLAN 4.9: the card of the number typed fills the phone order, never over what was written.

const PIN = { lat: -12.03, lng: -77.01 };
const CARD: CustomerCard = {
  id: '900000052',
  phone: '900000052',
  name: 'R. Vecina',
  addressLine: 'Jr. Ficticio 45',
  reference: 'Portón verde',
  point: PIN,
  pointBy: 'driver-1',
  pointAt: new Date('2026-12-20T15:00:00Z'),
  updatedBy: 'central-1',
  updatedAt: new Date('2026-12-20T15:00:00Z'),
  consentBy: 'central-1',
  consentAt: new Date('2026-12-20T15:00:00Z'),
  lastOrderAt: new Date('2026-12-20T15:00:00Z'),
};
const AT_THE_DOOR: CustomerCard = {
  ...CARD,
  name: null,
  addressLine: null,
  reference: null,
  updatedBy: null,
  updatedAt: null,
};
const TYPED = { ...EMPTY_PHONE_ORDER, phone: '900 000 052' };

describe('cardReplacesTyped', () => {
  it('replaces nothing on a form with only the phone typed', () => {
    expect(cardReplacesTyped(TYPED, CARD)).toBe(false);
  });

  it.each([
    ['a different name', { name: 'Otra persona' }],
    ['a different address', { addressLine: 'Av. Otra 1' }],
    ['a different reference', { reference: 'Casa azul' }],
    ['a different pin', { point: { lat: -12.1, lng: -77.02 } }],
  ])('asks first over %s', (_what, typed) => {
    expect(cardReplacesTyped({ ...TYPED, ...typed }, CARD)).toBe(true);
  });

  it('does not ask over what the card says the same, spaces aside', () => {
    expect(cardReplacesTyped({ ...TYPED, name: ' R. Vecina ', point: PIN }, CARD)).toBe(false);
  });

  it('leaves alone what a card from the door does not have', () => {
    expect(cardReplacesTyped({ ...TYPED, name: 'Otra persona' }, AT_THE_DOOR)).toBe(false);
  });
});

describe('isCardInForm', () => {
  it('is false until the card is used', () => {
    expect(isCardInForm(TYPED, CARD)).toBe(false);
  });

  it('is true once every field of the card is in the form', () => {
    const used = {
      ...TYPED,
      name: 'R. Vecina',
      addressLine: 'Jr. Ficticio 45',
      reference: 'Portón verde',
      point: PIN,
    };
    expect(isCardInForm(used, CARD)).toBe(true);
  });

  it('only needs the pin for a card a driver created at the door', () => {
    expect(isCardInForm({ ...TYPED, name: 'Quien sea', point: PIN }, AT_THE_DOOR)).toBe(true);
  });
});

describe('cardLabel', () => {
  it('names the card, or gives the phone when it has no name', () => {
    expect(cardLabel(CARD, '900 000 052')).toBe('R. Vecina');
    expect(cardLabel(AT_THE_DOOR, '900 000 052')).toBe('900 000 052');
  });
});

describe('replacedFields', () => {
  it('lists what would change, before and after, and nothing typed the same', () => {
    const typed = { ...TYPED, name: 'Otra persona', addressLine: 'Jr. Ficticio 45', point: PIN };
    expect(replacedFields(typed, CARD)).toEqual([
      { label: 'Nombre', typed: 'Otra persona', fromCard: 'R. Vecina' },
    ]);
  });

  it('names the pin when it would move', () => {
    const typed = { ...TYPED, point: { lat: -12.1, lng: -77.02 } };
    expect(replacedFields(typed, CARD).map((field) => field.label)).toEqual(['Punto']);
  });
});
