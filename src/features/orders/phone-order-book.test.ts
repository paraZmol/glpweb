import { describe, expect, it } from 'vitest';
import type { CustomerCard } from '../../domain/customers/customer-book';
import {
  cardLabel,
  cardReplacesTyped,
  clearsCardData,
  isCardInForm,
  isCardSeen,
  phoneOrderCardFound,
  phoneOrderPatchOfPhone,
  phoneOrderUseCard,
  replacedFields,
} from './phone-order-book';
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

describe('phoneOrderPatchOfPhone', () => {
  // ux-reviewer, 2026-12-22: the data of one card stayed under another number (decision 22).
  const USED = { ...TYPED, ...phoneOrderUseCard(CARD) };

  it('empties what the card filled in and nobody edited, the pin included', () => {
    expect(phoneOrderPatchOfPhone(USED, '900000053')).toEqual({
      phone: '900000053',
      name: '',
      addressLine: '',
      reference: '',
      point: null,
      cardPoint: null,
      fromCard: null,
    });
  });

  it('keeps what was edited after using the card', () => {
    const edited = { ...USED, name: 'R. Vecina Ruiz', point: { lat: -12.04, lng: -77.02 } };
    const patch = phoneOrderPatchOfPhone(edited, '90000005');
    expect(patch).not.toHaveProperty('name');
    expect(patch).not.toHaveProperty('point');
    expect(patch).toMatchObject({ addressLine: '', reference: '', fromCard: null });
  });

  it('changes nothing else when the same number is written otherwise', () => {
    expect(phoneOrderPatchOfPhone(USED, '900 000 052')).toEqual({ phone: '900 000 052' });
  });

  it('leaves alone a form the book never filled', () => {
    const typed = { ...TYPED, name: 'Ana', addressLine: 'Av. Uno 1', point: PIN };
    expect(phoneOrderPatchOfPhone(typed, '900000053')).toEqual({
      phone: '900000053',
      cardPoint: null,
      fromCard: null,
    });
  });

  it('empties only the pin of a card a driver created at the door', () => {
    const used = { ...TYPED, name: 'Ana', ...phoneOrderUseCard(AT_THE_DOOR) };
    expect(phoneOrderPatchOfPhone(used, '900000053')).toEqual({
      phone: '900000053',
      point: null,
      cardPoint: null,
      fromCard: null,
    });
  });
});

describe('clearsCardData', () => {
  // ux-reviewer, 2026-12-22: the form emptied itself in silence; now a line says so.
  const USED = { ...TYPED, ...phoneOrderUseCard(CARD) };
  const AT_THE_DOOR_USED = { ...TYPED, ...phoneOrderUseCard(AT_THE_DOOR) };

  it.each([
    ['the card filled the form', true, phoneOrderPatchOfPhone(USED, '900000053')],
    ['a door card, only its pin', true, phoneOrderPatchOfPhone(AT_THE_DOOR_USED, '9')],
    ['the book never filled it', false, phoneOrderPatchOfPhone(TYPED, '900000053')],
    ['the same number written otherwise', false, phoneOrderPatchOfPhone(USED, '900 000 052')],
  ])('%s: %s', (_case, expected, patch) => {
    expect(clearsCardData(patch)).toBe(expected);
  });
});

// Legal §3b, 2026-12-23: a card found at the lookup and deleted before registering is not saved
// again, since the office did not ask the person this time.
describe('the cards found during the call', () => {
  it('remembers a card found once, also after another number', () => {
    const found = { ...TYPED, ...phoneOrderCardFound(TYPED, '900000052') };
    const other = { ...found, ...phoneOrderPatchOfPhone(found, '900000053') };

    expect(phoneOrderCardFound(found, '900000052')).toBeNull();
    expect(isCardSeen({ ...other, phone: '900 000 052' })).toBe(true);
    expect(isCardSeen(other)).toBe(false);
  });

  it('says no card was seen when the lookup never found one', () => {
    expect(isCardSeen({ ...TYPED, phone: '900000052' })).toBe(false);
    expect(isCardSeen({ ...TYPED, phone: '9' })).toBe(false);
  });
});
