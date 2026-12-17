import { describe, expect, it } from 'vitest';
import { count, renderStatic, tags, textOf } from '../../../tests/support/render-static';
import { CANCEL_REASONS } from '../../domain/orders/reasons';
import type { OrderContact } from '../../domain/orders/contact';
import type { Order } from '../../domain/orders/order';
import { line, product } from '../../domain/orders/test-fixtures';
import { promotion } from '../../../tests/support/pricing-fixtures';
import { shift } from '../../domain/shifts/test-fixtures';
import { emptyPlantStock } from '../../domain/stock/plant-stock';
import { driverOptions } from '../../features/shifts/dispatch-drivers';
import { AssignPanel } from './assign-panel';
import { CancelPanel } from './cancel-panel';
import { OrderBoard } from './order-board';
import { OrderLog } from './order-log';
import { RatingRow } from './ratings-list';
import { OrderLines } from './order-lines';
import { PhoneOrderNoPromotions } from './phone-order-notices';
import { PhoneOrderSummary } from './phone-order-summary';
import { ShiftRequestCard } from './shift-request-card';

const NOW = new Date('2026-12-05T15:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const ACTOR = { uid: 'office-1', role: 'dispatcher' } as const;

function orderOf(patch: Partial<Order> = {}): Order {
  return {
    id: 'AbCdEfGhIjKlMnOpQrSt',
    status: 'pending',
    origin: 'phone',
    customerUid: null,
    zone: { lat: -12.04, lng: -77.04 },
    lines: [line({ quantity: 2 })],
    currency: 'PEN',
    totalCents: 10_400,
    outsideCoverage: false,
    promisedMinutes: 25,
    driverUid: null,
    shiftId: null,
    createdBy: 'office-1',
    createdAt: minutesAgo(10),
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    payment: null,
    cancellation: null,
    ...patch,
  };
}

const CONTACT: OrderContact = {
  orderId: 'AbCdEfGhIjKlMnOpQrSt',
  customerUid: null,
  customerName: 'R. Vecina',
  customerPhone: '900000052',
  address: { point: { lat: -12.04, lng: -77.04 }, line: 'Jr. Ficticio 45', reference: null },
  createdAt: minutesAgo(10),
};

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });
const boardOf = (orders: Order[]) =>
  html(
    <OrderBoard
      orders={orders}
      contacts={new Map([[CONTACT.orderId, CONTACT]])}
      driverNames={new Map([['d1', 'C. Repartidor']])}
      now={NOW}
      selectedId={null}
      onSelect={() => {}}
    />,
  );

describe('the board of orders', () => {
  it('groups the orders by state and shows who, how many, how much and how long', () => {
    const text = textOf(
      boardOf([
        orderOf(),
        orderOf({ id: 'second0000000000000X', status: 'assigned', driverUid: 'd1' }),
      ]),
    );

    expect(text).toContain('Por asignar');
    expect(text).toContain('Con repartidor');
    expect(text).toContain('R. Vecina');
    expect(text).toContain('2 balones');
    expect(text).toContain('S/ 104.00');
    expect(text).toContain('Lleva 10 min · prometido 25 min');
    expect(text).toContain('C. Repartidor');
    expect(text).toContain('Ninguno por ahora.');
  });

  it('turns a pending order that waited longer than it promised into an alert', () => {
    expect(textOf(boardOf([orderOf({ createdAt: minutesAgo(40) })]))).toContain('Atrasado');
    expect(textOf(boardOf([orderOf()]))).not.toContain('Atrasado');
  });

  it('says when an order is outside the coverage, and what to do when there is none', () => {
    expect(textOf(boardOf([orderOf({ outsideCoverage: true })]))).toContain('Fuera de tu zona');
    expect(textOf(boardOf([]))).toContain('No hay pedidos en curso.');
  });

  it('makes every order a button the keyboard reaches', () => {
    expect(count(boardOf([orderOf()]), /<button\b/)).toBe(1);
  });
});

describe('the cancellation', () => {
  it('offers every reason of the domain, and asks for the note as optional', () => {
    const out = html(
      <CancelPanel
        distributorId="d"
        order={orderOf()}
        actor={ACTOR}
        driverName={null}
        onBack={() => {}}
        onDone={() => {}}
      />,
    );

    expect(tags(out, 'button').filter((tag) => tag.includes('role="radio"'))).toHaveLength(
      CANCEL_REASONS.length,
    );
    expect(textOf(out)).toContain('Nota (opcional)');
    expect(textOf(out)).toContain('0 de 200 caracteres');
  });

  it('asks to call the driver first when the order is already on the way', () => {
    const out = html(
      <CancelPanel
        distributorId="d"
        order={orderOf({ status: 'onTheWay', driverUid: 'busy' })}
        actor={ACTOR}
        driverName="B. Ocupado"
        onBack={() => {}}
        onDone={() => {}}
      />,
    );

    expect(textOf(out)).toContain('Va con B. Ocupado. Llama antes de cancelar.');
  });
});

describe('the assignment', () => {
  const shifts = [
    shift({ id: 's1', driverUid: 'free', driverName: 'F. Libre', approvedLoad: { p00: 4 } }),
    shift({ id: 's2', driverUid: 'busy', driverName: 'B. Ocupado', currentOrderId: 'o1' }),
  ];
  const busyOrder = orderOf({ id: 'o1', status: 'assigned', driverUid: 'busy' });

  it('lets only a free driver be chosen and says why the others cannot', () => {
    const options = driverOptions(shifts, [busyOrder], orderOf());
    const out = html(
      <AssignPanel
        distributorId="d"
        order={orderOf()}
        actor={ACTOR}
        driverName={null}
        options={options}
        onCancel={() => {}}
        onDone={() => {}}
      />,
    );

    expect(textOf(out)).toContain('F. Libre');
    expect(textOf(out)).toContain('Libre');
    expect(textOf(out)).toContain('Con pedido');
    expect(count(out, /<button\b[^>]*role="radio"[^>]*\sdisabled=""/)).toBe(1);
  });

  it('asks why when the order is passed from one driver to another', () => {
    const out = html(
      <AssignPanel
        distributorId="d"
        order={busyOrder}
        actor={ACTOR}
        driverName="B. Ocupado"
        options={[]}
        onCancel={() => {}}
        onDone={() => {}}
      />,
    );

    expect(textOf(out)).toContain('Por qué lo cambias');
    expect(textOf(out)).toContain('Ahora no hay repartidores con la jornada aprobada');
  });
});

describe('the request of a shift', () => {
  const products = [product('p00'), product('p01', { name: 'Balón 45 kg', weightKg: 45 })];
  const request = shift({
    status: 'requested',
    declaredLoad: { p00: 5, p01: 2 },
    approvedLoad: null,
  });
  const render = (canDecide: boolean, full = 5) =>
    html(
      <ShiftRequestCard
        distributorId="d"
        shift={request}
        actor={ACTOR}
        products={products}
        stock={[
          { ...emptyPlantStock('p00'), full },
          { ...emptyPlantStock('p01'), full: 9 },
        ]}
        canDecide={canDecide}
        onDecided={() => {}}
      />,
    );

  it('shows the load against the plant and lets the central approve or reject', () => {
    const out = render(true);

    expect(textOf(out)).toContain('Pidió 5 · en planta 5 llenos');
    expect(textOf(out)).toContain('Aprobar salida');
    expect(textOf(out)).toContain('Rechazar');
    expect(textOf(out)).not.toContain('faltan');
  });

  it('warns what falls short and keeps the approval from going out', () => {
    const out = render(true, 3);

    expect(textOf(out)).toContain('En planta faltan 2.');
    expect(
      tags(out, 'button').find((tag) => tag.includes('data-disabled') || tag.includes('disabled')),
    ).toBeDefined();
    expect(textOf(out)).toContain('La planta no tiene llenos suficientes');
  });

  it('shows no control to decide when the distributor is read-only', () => {
    const out = textOf(render(false));

    expect(out).not.toContain('Aprobar salida');
    expect(out).not.toContain('Rechazar');
  });
});

describe('the log of an order', () => {
  it('names who did what, when, and keeps the note', () => {
    const out = textOf(
      html(
        <OrderLog
          entries={[
            {
              from: null,
              to: 'pending',
              at: NOW,
              byUid: 'o',
              byRole: 'dispatcher',
              driverUid: null,
              previousDriverUid: null,
              reason: null,
              note: null,
            },
            {
              from: 'pending',
              to: 'cancelled',
              at: NOW,
              byUid: 'o',
              byRole: 'owner',
              driverUid: null,
              previousDriverUid: null,
              reason: 'other',
              note: 'Llamó otra vez',
            },
          ]}
          hasFailed={false}
          driverNames={new Map()}
          onRetry={() => {}}
        />,
      ),
    );

    expect(out).toContain('Pedido registrado');
    expect(out).toContain('Cancelado. Otro motivo');
    expect(out).toContain('Nota: Llamó otra vez');
    expect(out).toContain('Titular');
  });

  it('keeps its place while it loads', () => {
    const out = textOf(
      html(
        <OrderLog entries={null} hasFailed={false} driverNames={new Map()} onRetry={() => {}} />,
      ),
    );

    expect(out).toContain('Cargando la bitácora');
  });
});

describe('a rating on the office list (user, 2026-12-13)', () => {
  const ratingOf = (score: number, driverName: string | null = 'R. Reparto') => ({
    rating: {
      orderId: 'AbCdEfGhIjKlMnOpQrSt',
      customerUid: 'customer-1',
      driverUid: 'driver-1',
      score,
      createdAt: NOW,
    },
    driverName,
  });
  const text = (score: number, driverName?: string | null) =>
    textOf(renderStatic(<RatingRow delivery={ratingOf(score, driverName)} />));

  it('names who delivered and the order, never the customer', () => {
    const shown = text(4);

    expect(shown).toContain('Entrega de R. Reparto');
    expect(shown).toContain('Pedido #QRST');
    expect(shown).not.toContain('customer-1');
    expect(shown).not.toContain('Calificación baja');
  });

  it('flags a low score and a driver no longer on the staff', () => {
    const shown = text(2, null);

    expect(shown).toContain('Calificación baja: conversa con quien entregó.');
    expect(shown).toContain('Entrega de alguien que ya no está en el personal');
  });
});

// PLAN 4.2: the office reads the same frozen lines, and says the offers aloud on the phone.
describe('the promotions of an order', () => {
  // 2 refills of S/ 52.00 at S/ 42.00, and one more at list price.
  const promoted = line({
    quantity: 2,
    unitPriceCents: 4200,
    discountCents: 2000,
    promotionId: 'o00',
  });
  const lines = [promoted, line({ productId: 'p01' })];

  it('shows the offer, the list price struck and the saving on the frozen order', () => {
    const markup = renderStatic(
      <OrderLines order={{ lines, totalCents: 8400 + 5200, currency: 'PEN' }} />,
      { path: '/' },
    );
    const text = textOf(markup);

    expect(text).toContain('Oferta');
    expect(text).toContain('Antes S/ 104.00');
    expect(text).toContain('S/ 136.00');
    expect(text).toContain('Ahorras S/ 20.00 con ofertas.');
    expect(count(markup, /<s[\s>]/)).toBe(1);
  });

  // PLAN 4.2 (user 2026-12-13): the office reads the name frozen in the line.
  it('names the promotion frozen in the line', () => {
    const named = { ...promoted, promotionTitle: 'Semana del gas' };
    const text = textOf(
      renderStatic(<OrderLines order={{ lines: [named], totalCents: 8400, currency: 'PEN' }} />, {
        path: '/',
      }),
    );

    expect(text).toContain('Semana del gas · Ahorras S/ 20.00');
  });

  it('lists only the lines with an offer, by name, before the total to read back', () => {
    const totals = {
      totalCents: 13_600,
      listTotalCents: 15_600,
      discountCents: 2000,
      cylinders: 3,
      expectedEmpties: 3,
    };
    const promotions = [promotion({ id: 'o00', title: 'Semana del gas' })];
    const text = textOf(
      renderStatic(
        <PhoneOrderSummary
          pricing={{ lines, totals, leftOut: new Map() }}
          promotions={promotions}
          currency="PEN"
          minutes={25}
          distributorName="Gas Demo Norte"
        />,
        { path: '/' },
      ),
    );

    expect(text).toContain('Semana del gas · Ahorras S/ 20.00');
    expect(text).not.toContain('Balón 10 kg · Marca Uno · Ahorras');
    expect(text).toContain('S/ 136.00');
    expect(text).toContain('Ahorras S/ 20.00 con ofertas.');
    expect(text).toContain('Dile a quien llama el total (S/ 136.00)');
  });
});

// PLAN 4.2 (user 2026-12-13): without the promotions the call is taken at list price, saying so.
describe('the phone order without promotions', () => {
  it('says the order goes at list price, that the total shown is the one saved, and offers a retry', () => {
    const markup = renderStatic(<PhoneOrderNoPromotions retry={() => undefined} busy={false} />, {
      path: '/',
    });
    const text = textOf(markup);

    expect(text).toContain('No se pudieron cargar las promociones.');
    expect(text).toContain('a precio de lista: el total que ves es el que se guarda.');
    expect(text).toContain('Volver a cargar las promociones');
    expect(markup).toContain('role="status"');
  });

  it('keeps the retry busy while it reads, so it is not pressed twice', () => {
    const markup = renderStatic(<PhoneOrderNoPromotions retry={() => undefined} busy />, {
      path: '/',
    });

    expect(markup).toContain('aria-busy="true"');
    expect(textOf(markup)).toContain('Cargando las promociones…');
  });
});

// User 2026-12-13 (legal review): the cap of offers per order is said where the total is read.
describe('the phone order over the cap of offers', () => {
  it('says only the offers that save the most apply', () => {
    const totals = {
      totalCents: 5200,
      listTotalCents: 5200,
      discountCents: 0,
      cylinders: 1,
      expectedEmpties: 1,
    };
    const summary = (isLeftOut: boolean) =>
      textOf(
        renderStatic(
          <PhoneOrderSummary
            pricing={{
              lines: [line()],
              totals,
              leftOut: new Map(isLeftOut ? [['p00:refill', 'offerCap' as const]] : []),
            }}
            promotions={[]}
            currency="PEN"
            minutes={25}
            distributorName="Gas Demo Norte"
          />,
          { path: '/' },
        ),
      );
    const NOTE =
      'Cada pedido lleva como máximo 3 ofertas distintas: se aplican las que más ahorran.';

    expect(summary(true)).toContain(NOTE);
    expect(summary(false)).not.toContain(NOTE);
  });
});
