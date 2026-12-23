import { describe, expect, it } from 'vitest';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import type { CustomerCard } from '../../domain/customers/customer-book';
import { EMPTY_PHONE_ORDER } from '../../features/orders/phone-order-form';
import { PhoneOrderBookOffer } from './phone-order-book';
import { PhoneOrderSaveToBook } from './phone-order-save-to-book';

// PLAN 4.9 and docs/legal/avisos-pedidos.md §3b: the card of the number typed, and the box.

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });
const PIN = { lat: -12.03, lng: -77.01 };
const CARD: CustomerCard = {
  id: '900000052',
  phone: '900000052',
  name: 'R. Vecina',
  addressLine: 'Jr. Ficticio 45',
  reference: null,
  point: PIN,
  pointBy: 'central-1',
  pointAt: new Date('2026-12-20T15:00:00Z'),
  updatedBy: 'central-1',
  updatedAt: new Date('2026-12-20T15:00:00Z'),
  consentBy: 'central-1',
  consentAt: new Date('2026-12-20T15:00:00Z'),
  lastOrderAt: new Date('2026-12-20T15:00:00Z'),
};
const ready = (data: CustomerCard | null) => ({ status: 'ready' as const, data, reload: () => {} });
const offer = (form = { ...EMPTY_PHONE_ORDER, phone: '900000052' }, card = ready(CARD)) =>
  textOf(html(<PhoneOrderBookOffer card={card} form={form} change={() => {}} />));

describe('PhoneOrderBookOffer', () => {
  it('tells the staff not to read the card first, and offers it by name', () => {
    const text = offer();
    expect(text).toContain('Este número está en la libreta.');
    expect(text).toContain('no se los leas tú');
    expect(text).toContain('Usar los datos de R. Vecina');
  });

  it('says nothing for a number without a card', () => {
    expect(offer(undefined, ready(null))).not.toContain('libreta');
  });

  it('only reminds to compare once the card is in the form', () => {
    const used = {
      ...EMPTY_PHONE_ORDER,
      name: 'R. Vecina',
      addressLine: 'Jr. Ficticio 45',
      point: PIN,
    };
    expect(offer(used)).toContain('compáralos con lo que diga la persona');
    expect(offer(used)).not.toContain('Usar los datos');
  });
});

describe('PhoneOrderSaveToBook', () => {
  it('is unticked, with the script to ask first and when to tick it', () => {
    const markup = html(
      <PhoneOrderSaveToBook checked={false} distributorName="Gas Demo" onChange={() => {}} />,
    );
    expect(markup).not.toMatch(/name="saveToBook"[^>]*checked/);
    expect(textOf(markup)).toContain('Guardar en la libreta de clientes');
    expect(textOf(markup)).toContain('¿Quieres que Gas Demo guarde tu nombre');
    expect(textOf(markup)).toContain('Leer a la persona antes de marcar');
    expect(textOf(markup)).toContain('Si no acepta, el pedido se registra igual');
    expect(textOf(markup)).toContain(
      'Márcala solo si la persona dijo que sí después de oír el texto.',
    );
  });
});
