import { describe, expect, it } from 'vitest';
import { product } from '../../domain/orders/test-fixtures';
import { EMPTY_PHONE_ORDER, phoneOrderTotal, preparePhoneOrder } from './phone-order-form';

const PLANT = { lat: -12.05, lng: -77.04 };
const PRODUCTS = [product('p00')];
const FILLED = {
  ...EMPTY_PHONE_ORDER,
  name: ' R. Vecina ',
  phone: '900 000 052',
  addressLine: 'Jr. Ficticio 45',
  reference: '',
  cart: [{ productId: 'p00', saleMode: 'refill' as const, quantity: 2 }],
};

describe('the form of an order taken by phone', () => {
  it('prepares the contact the repository takes, trimmed and with the phone normalised', () => {
    expect(preparePhoneOrder(FILLED, PLANT, PRODUCTS)).toEqual({
      ok: true,
      contact: {
        customerName: 'R. Vecina',
        customerPhone: '900000052',
        address: { point: PLANT, line: 'Jr. Ficticio 45', reference: null },
      },
    });
  });

  it('uses the pin when there is one, and the plant when there is none', () => {
    const pin = { lat: -12.03, lng: -77.01 };
    const check = preparePhoneOrder({ ...FILLED, point: pin }, PLANT, PRODUCTS);

    expect(check.ok && check.contact.address.point).toEqual(pin);
  });

  it('says what is missing, field by field', () => {
    const check = preparePhoneOrder(EMPTY_PHONE_ORDER, PLANT, PRODUCTS);

    expect(check).toMatchObject({
      ok: false,
      errors: {
        name: expect.stringContaining('nombre'),
        phone: expect.stringContaining('celular'),
        addressLine: expect.stringContaining('dirección'),
        cart: 'Agrega al menos un producto.',
      },
    });
  });

  it('refuses a phone that is not a mobile number', () => {
    const check = preparePhoneOrder({ ...FILLED, phone: '12345' }, PLANT, PRODUCTS);

    expect(check.ok).toBe(false);
  });

  it('allows up to 99 cylinders, above the limit of the app, and no more', () => {
    const cart = (quantity: number) => [
      { productId: 'p00', saleMode: 'refill' as const, quantity },
    ];

    expect(preparePhoneOrder({ ...FILLED, cart: cart(99) }, PLANT, PRODUCTS).ok).toBe(true);
    expect(preparePhoneOrder({ ...FILLED, cart: cart(100) }, PLANT, PRODUCTS)).toMatchObject({
      ok: false,
      errors: { cart: expect.stringContaining('99') },
    });
  });

  it('totals the cart in cents, or null while it cannot be sold', () => {
    expect(phoneOrderTotal(FILLED.cart, PRODUCTS)).toBe(10_400);
    expect(phoneOrderTotal([], PRODUCTS)).toBeNull();
  });
});
