import { describe, expect, it } from 'vitest';
import { product } from '../../domain/orders/test-fixtures';
import {
  EMPTY_PHONE_ORDER,
  isPhoneOrderStarted,
  phoneOrderPatchOfCard,
  phoneOrderTotal,
  preparePhoneOrder,
} from './phone-order-form';

const PRODUCTS = [product('p00')];
const PIN = { lat: -12.03, lng: -77.01 };
const FILLED = {
  ...EMPTY_PHONE_ORDER,
  name: ' R. Vecina ',
  phone: '900 000 052',
  addressLine: 'Jr. Ficticio 45',
  reference: '',
  point: PIN,
  cart: [{ productId: 'p00', saleMode: 'refill' as const, quantity: 2 }],
  informed: true,
};

describe('the form of an order taken by phone', () => {
  it('prepares the contact the repository takes, trimmed and with the phone normalised', () => {
    expect(preparePhoneOrder(FILLED, PRODUCTS)).toEqual({
      ok: true,
      contact: {
        customerName: 'R. Vecina',
        customerPhone: '900000052',
        address: { point: PIN, line: 'Jr. Ficticio 45', reference: null },
      },
    });
  });

  it('does not take an order without a pin: it would send the driver to the plant', () => {
    const check = preparePhoneOrder({ ...FILLED, point: null }, PRODUCTS);

    expect(check).toMatchObject({
      ok: false,
      errors: { point: expect.stringContaining('quien reparte iría a la planta') },
    });
  });

  it('does not take an order until the staff ticks that the caller was warned', () => {
    const check = preparePhoneOrder({ ...FILLED, informed: false }, PRODUCTS);

    expect(check).toMatchObject({
      ok: false,
      errors: { informed: expect.stringContaining('avisaste') },
    });
  });

  it('says what is missing, field by field', () => {
    const check = preparePhoneOrder(EMPTY_PHONE_ORDER, PRODUCTS);

    expect(check).toMatchObject({
      ok: false,
      errors: {
        name: expect.stringContaining('nombre'),
        phone: expect.stringContaining('celular'),
        addressLine: expect.stringContaining('dirección'),
        point: expect.stringContaining('punto'),
        cart: 'Agrega al menos un producto.',
      },
    });
  });

  it('refuses a phone that is not a mobile number', () => {
    const check = preparePhoneOrder({ ...FILLED, phone: '12345' }, PRODUCTS);

    expect(check.ok).toBe(false);
  });

  it('allows up to 99 cylinders, above the limit of the app, and no more', () => {
    const cart = (quantity: number) => [
      { productId: 'p00', saleMode: 'refill' as const, quantity },
    ];

    expect(preparePhoneOrder({ ...FILLED, cart: cart(99) }, PRODUCTS).ok).toBe(true);
    expect(preparePhoneOrder({ ...FILLED, cart: cart(100) }, PRODUCTS)).toMatchObject({
      ok: false,
      errors: { cart: expect.stringContaining('99') },
    });
  });

  it('totals the cart in cents, or null while it cannot be sold', () => {
    expect(phoneOrderTotal(FILLED.cart, PRODUCTS)).toBe(10_400);
    expect(phoneOrderTotal([], PRODUCTS)).toBeNull();
  });

  it('knows whether the person typed or marked anything worth keeping', () => {
    expect(isPhoneOrderStarted(EMPTY_PHONE_ORDER)).toBe(false);
    expect(isPhoneOrderStarted({ ...EMPTY_PHONE_ORDER, name: '   ' })).toBe(false);
    expect(isPhoneOrderStarted({ ...EMPTY_PHONE_ORDER, phone: '9' })).toBe(true);
    expect(isPhoneOrderStarted({ ...EMPTY_PHONE_ORDER, point: PIN })).toBe(true);
    expect(isPhoneOrderStarted({ ...EMPTY_PHONE_ORDER, cart: FILLED.cart })).toBe(true);
  });
});

// PLAN 4.9: a card of the book fills the form in.
describe('filling the form from a card of the book', () => {
  const CARD = {
    id: '900000052',
    phone: '900000052',
    name: 'R. Vecina',
    addressLine: 'Jr. Ficticio 45',
    reference: 'Portón verde',
    point: PIN,
    pointBy: 'driver-a',
    pointAt: new Date('2026-12-01T15:00:00Z'),
    updatedBy: 'dispatcher-a',
    updatedAt: new Date('2026-12-01T14:00:00Z'),
    consentBy: 'dispatcher-a',
    consentAt: new Date('2026-12-01T14:00:00Z'),
    lastOrderAt: new Date('2026-12-01T14:00:00Z'),
  };

  it('fills name, address, reference and pin', () => {
    expect(phoneOrderPatchOfCard(CARD)).toEqual({
      phone: '900000052',
      name: 'R. Vecina',
      addressLine: 'Jr. Ficticio 45',
      reference: 'Portón verde',
      point: PIN,
    });
  });

  it('leaves alone what a card a driver created at the door does not have', () => {
    const fromDoor = { ...CARD, name: null, addressLine: null, reference: null };
    expect(phoneOrderPatchOfCard(fromDoor)).toEqual({ phone: '900000052', point: PIN });
  });

  it('does not count ticking "guardar en libreta" alone as a started order', () => {
    expect(isPhoneOrderStarted({ ...EMPTY_PHONE_ORDER, saveToBook: true })).toBe(false);
  });
});
