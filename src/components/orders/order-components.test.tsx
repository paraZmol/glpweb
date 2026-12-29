import { describe, expect, it } from 'vitest';
import { publicDistributorOf } from '../../../tests/support/account-fixtures';
import {
  NOW as PRICING_NOW,
  product as pricingProduct,
  promotion as pricingPromotion,
} from '../../../tests/support/pricing-fixtures';
import { count, renderStatic, textOf } from '../../../tests/support/render-static';
import type { OrderContact } from '../../domain/orders/contact';
import type { OrderLine } from '../../domain/orders/lines';
import type { LeftOutCause } from '../../domain/orders/promotion-pricer';
import type { Order } from '../../domain/orders/order';
import type { DeliveryRating } from '../../domain/orders/rating';
import { unlistedDistributor } from '../../domain/tenancy/unlisted';
import { OrderComplaints, DistributorContact } from './distributor-card';
import { CancelOrder } from './cancel-order';
import { OrderPaid } from './order-paid';
import { OrderReceipt } from './order-receipt';
import { OrderSummary } from './order-summary';
import { lineText, OrderRow } from './order-row';
import { PromotionNote } from './promotion-note';
import { RatingStep } from './rate-order';
import { RefreshLine } from './refresh-line';
import { StatusTimeline } from './status-timeline';

const AT = new Date('2026-11-20T17:00:00Z');
const LIMA = { name: 'Gas Demo Norte' } as const;
const DISTRIBUTOR = publicDistributorOf({});

const line = (patch: Partial<OrderLine> = {}): OrderLine => ({
  productId: 'p00',
  saleMode: 'refill',
  quantity: 2,
  brand: 'Marca Uno',
  name: 'Balón 10 kg',
  weightKg: 10,
  listPriceCents: 4800,
  unitPriceCents: 4800,
  discountCents: 0,
  promotionId: null,
  promotionTitle: null,
  ...patch,
});

function orderOf(patch: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    status: 'pending',
    origin: 'app',
    customerUid: 'u1',
    zone: { lat: -12.04, lng: -77.04 },
    lines: [line()],
    currency: 'PEN',
    totalCents: 9600,
    outsideCoverage: false,
    promisedMinutes: 25,
    driverUid: null,
    shiftId: null,
    createdBy: 'u1',
    createdAt: AT,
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
  orderId: 'o1',
  customerUid: 'u1',
  customerName: 'Z. Prueba',
  customerPhone: '900000001',
  address: {
    point: { lat: -12.04, lng: -77.04 },
    line: 'Calle Uno 123',
    reference: 'Portón verde',
  },
  createdAt: AT,
};

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });

describe('the receipt of an order (docs/legal/avisos-pedidos.md §2)', () => {
  it('shows what was saved: lines, total, payment, time, who receives and where', () => {
    const text = textOf(
      html(<OrderReceipt order={orderOf()} contact={CONTACT} distributor={LIMA} />),
    );

    expect(text).toContain('2 × Balón 10 kg · Marca Uno');
    expect(text).toContain('Recarga · 10 kg · S/ 48.00 cada uno');
    expect(text).toContain('S/ 96.00');
    expect(text).toContain('Pagas al recibir, directo a Gas Demo Norte.');
    expect(text).toContain('Tiempo estimado: unos 25 minutos (referencia, no garantía)');
    expect(text).toContain('Z. Prueba · 900 000 001');
    expect(text).toContain('Calle Uno 123');
    expect(text).toContain('Portón verde');
  });

  // PLAN 4.2: everything from the frozen lines; a "lleva 2, paga 1" pair shares product and mode.
  it('marks the lines with a promotion, strikes the list price and says what the order saves', () => {
    const lines = [
      line({ quantity: 2, unitPriceCents: 3800, discountCents: 2000, promotionId: 'o00' }),
      line({ quantity: 1, promotionId: 'o01' }),
      line({ quantity: 1, unitPriceCents: 0, discountCents: 4800, promotionId: 'o01' }),
    ];
    const markup = html(
      <OrderReceipt
        order={orderOf({ lines, totalCents: 7600 + 4800 })}
        contact={null}
        distributor={LIMA}
      />,
    );
    const text = textOf(markup);

    expect(text).toContain('Oferta');
    expect(text).toContain('Ahorras S/ 20.00');
    expect(text).toContain('Antes S/ 96.00');
    expect(text).toContain('Ahora S/ 76.00');
    expect(text).toContain('Gratis');
    expect(text).toContain('Ahorras S/ 48.00');
    expect(text).toContain('S/ 124.00');
    expect(text).toContain('Ahorras S/ 68.00 con ofertas.');
    expect(count(markup, /<s[\s>]/)).toBe(2);
  });

  // PLAN 4.2 (user 2026-12-13): the name of the promotion, frozen in the line; an order made
  // before it was stored (the test above) reads «Oferta» alone.
  it('names the promotion frozen in each line', () => {
    const lines = [
      line({
        quantity: 2,
        unitPriceCents: 3800,
        discountCents: 2000,
        promotionId: 'o00',
        promotionTitle: 'Semana del gas',
      }),
    ];
    const text = textOf(
      html(
        <OrderReceipt
          order={orderOf({ lines, totalCents: 7600 })}
          contact={null}
          distributor={LIMA}
        />,
      ),
    );

    expect(text).toContain('Oferta');
    expect(text).toContain('Semana del gas · Ahorras S/ 20.00');
  });

  it('says nothing of offers when no line took one', () => {
    const text = textOf(html(<OrderReceipt order={orderOf()} contact={null} distributor={LIMA} />));

    expect(text).not.toContain('Oferta');
    expect(text).not.toContain('Ahorras');
    expect(text).not.toContain('Antes');
  });

  it('repeats the notice of the refill and of the full cylinder according to the lines', () => {
    const refill = textOf(
      html(<OrderReceipt order={orderOf()} contact={null} distributor={LIMA} />),
    );
    const full = textOf(
      html(
        <OrderReceipt
          order={orderOf({ lines: [line({ saleMode: 'full', unitPriceCents: 17_500 })] })}
          contact={null}
          distributor={LIMA}
        />,
      ),
    );

    expect(refill).toContain('Recarga: entregas un balón vacío');
    expect(refill).not.toContain('Balón completo: incluye el envase.');
    expect(full).toContain('Balón completo: incluye el envase.');
    expect(full).toContain('Balón completo (incluye envase) · 10 kg');
    expect(full).not.toContain('Recarga: entregas un balón vacío');
  });

  it('uses the frozen total, not the sum of anything current', () => {
    const order = orderOf({ totalCents: 12_345 });

    expect(
      textOf(html(<OrderReceipt order={order} contact={null} distributor={LIMA} />)),
    ).toContain('S/ 123.45');
  });

  it('stops promising a time once the order is over', () => {
    const order = orderOf({ status: 'delivered', deliveredAt: AT });

    expect(
      textOf(html(<OrderReceipt order={order} contact={null} distributor={LIMA} />)),
    ).not.toContain('Tiempo estimado');
  });
});

// PLAN 5.4, docs/legal/avisos-pedidos.md §9.3 and §9.4.
describe('how the customer pays, in the receipt', () => {
  const WITH_YAPE = { name: 'Gas Demo Norte', yapePlinPhone: '900000019' };
  const receipt = (order: Order, distributor: typeof LIMA | typeof WITH_YAPE = WITH_YAPE) =>
    textOf(html(<OrderReceipt order={order} contact={null} distributor={distributor} />));

  it('with an order on its way and a number, says where to pay with Yape or Plin', () => {
    const out = html(
      <OrderReceipt
        order={orderOf({ status: 'onTheWay', onTheWayAt: AT })}
        contact={null}
        distributor={WITH_YAPE}
      />,
    );
    const text = textOf(out);

    expect(text).toContain('Pagas al recibir, directo a Gas Demo Norte.');
    expect(text).toMatch(/Paga con Yape o Plin:\s*900 000 019/);
    expect(text).toContain(
      'El pago va directo a Gas Demo Norte, no a Hornilla. Confirma el número con el repartidor antes de pagar.',
    );
    expect(out).toMatch(/<button[^>]*class="[^"]*h-12[^"]*"[^>]*>[^]*Copiar número/);
  });

  it('without a number says nothing of Yape nor Plin', () => {
    expect(receipt(orderOf(), LIMA)).not.toMatch(/Yape|Plin/);
  });

  it('a cancelled order offers no number to pay to', () => {
    expect(receipt(orderOf({ status: 'cancelled', cancelledAt: AT }))).not.toMatch(/Yape/);
  });

  it('delivered and paid, the receipt leaves how it was paid to the status (above the rating)', () => {
    const payment = { method: 'yape', amountCents: 9600 } as const;
    const text = receipt(orderOf({ status: 'delivered', deliveredAt: AT, payment }));

    expect(text).not.toContain('Pagaste con');
    expect(text).not.toContain('Paga con Yape');
  });

  it('delivered in cash, says the total, what was handed over, the change and who gives the receipt', () => {
    const payment = {
      method: 'cash',
      amountCents: 9600,
      paidWithCents: 10_000,
      changeCents: 400,
    } as const;
    const text = textOf(html(<OrderPaid payment={payment} currency="PEN" name="Gas Demo Norte" />));

    expect(text).toMatch(/Total\s*S\/ 96\.00\s*Pagaste con\s*S\/ 100\.00\s*Vuelto\s*S\/ 4\.00/);
    expect(text).toContain(
      'Pide tu comprobante a Gas Demo Norte. Hornilla no emite boleta ni factura.',
    );
  });

  it.each([
    ['yape', 'Yape'],
    ['plin', 'Plin'],
  ] as const)('delivered with %s, says so', (method, said) => {
    const payment = { method, amountCents: 9600 };
    const text = textOf(html(<OrderPaid payment={payment} currency="PEN" name="Gas Demo Norte" />));

    expect(text).toMatch(new RegExp(`Total\\s*S/ 96\\.00\\s*Pagaste con\\s*${said}`));
    expect(text).not.toContain('Vuelto');
  });
});

describe('where an order stands', () => {
  it('marks the step it is in and the ones behind it', () => {
    const out = html(<StatusTimeline order={orderOf({ status: 'onTheWay', onTheWayAt: AT })} />);

    expect(count(out, /aria-current="step"/)).toBe(1);
    expect(textOf(out)).toContain('En camino (ahora)');
  });

  it('closes the line when it is delivered', () => {
    const out = html(<StatusTimeline order={orderOf({ status: 'delivered', deliveredAt: AT })} />);

    expect(count(out, /aria-current="step"/)).toBe(0);
    expect(textOf(out)).toContain('Entregado');
  });
});

describe('cancelling', () => {
  const view = (order: Order) =>
    textOf(
      html(<CancelOrder distributor={DISTRIBUTOR} order={order} uid="u1" onDone={() => {}} />),
    );

  it('offers it while nobody has the order', () => {
    expect(view(orderOf())).toContain('Cancelar pedido');
  });

  it('sends the customer to the phone once there is a driver', () => {
    const text = view(orderOf({ status: 'assigned', driverUid: 'd1' }));

    expect(text).toContain(
      'Tu pedido ya tiene repartidor. Para cancelarlo, llama a Gas Demo Norte:',
    );
    expect(text).not.toContain('Cancelar pedido');
  });

  it('offers nothing for an order that is over', () => {
    const text = view(orderOf({ status: 'delivered' }));

    expect(text).not.toContain('Cancelar');
    expect(text).not.toContain('repartidor');
  });
});

describe('rating the delivery (user, 2026-12-13)', () => {
  const view = (order: Order, rating: DeliveryRating | null = null) =>
    textOf(
      html(
        <RatingStep
          distributorId="d1"
          distributorName="Gas Demo Norte"
          order={order}
          uid="u1"
          rating={rating}
          onRated={() => {}}
        />,
      ),
    );

  it('asks about the person who delivered, once, with who reads it', () => {
    const text = view(orderOf({ status: 'delivered' }));

    expect(text).toContain('¿Cómo te trató la persona que te llevó el gas?');
    expect(text).toContain('Califica la entrega de 1 a 5 (opcional)');
    expect(text).toContain('La ven solo Gas Demo Norte: su titular y su central de pedidos.');
    expect(text).toContain('Quien te entregó el pedido no la ve ni sabe quién la puso.');
    expect(text).toContain('Se da una sola vez y no se cambia.');
  });

  it('only thanks when it was rated already', () => {
    const rating = {
      orderId: 'o1',
      customerUid: 'u1',
      driverUid: 'driver-1',
      score: 4,
      createdAt: new Date('2026-12-13T15:00:00Z'),
    };
    const text = view(orderOf({ status: 'delivered' }), rating);

    expect(text).toContain('Gracias por calificar.');
    expect(text).toContain('Quien te la entregó no ve tu calificación.');
    expect(text).not.toContain('Enviar calificación');
  });
});

describe('the list', () => {
  it('summarises two lines and counts the rest', () => {
    const three = orderOf({
      lines: [line(), line({ productId: 'p01' }), line({ productId: 'p02' })],
    });

    expect(lineText(line())).toBe('2 × Balón 10 kg · Marca Uno');
    expect(
      textOf(html(<OrderRow order={three} distributor={{ id: 'd1', slug: 'g' }} />)),
    ).toContain('y 1 más');
  });

  it('writes the date of an order of today as "Hoy," and gives its link a finger-sized area', () => {
    const out = html(
      <OrderRow order={orderOf({ createdAt: new Date() })} distributor={{ id: 'd1', slug: 'g' }} />,
    );

    expect(textOf(out)).toMatch(/Hoy, \d{1,2}:\d{2}/);
    expect(out).toContain('min-h-11');
  });

  it('offers to repeat only an order that is over', () => {
    const row = (order: Order) =>
      textOf(html(<OrderRow order={order} distributor={{ id: 'd1', slug: 'gas-demo-norte' }} />));

    expect(row(orderOf({ status: 'delivered', deliveredAt: AT }))).toContain('Pedir lo mismo');
    expect(row(orderOf({ status: 'cancelled', cancelledAt: AT }))).toContain('Pedir lo mismo');
    expect(row(orderOf())).not.toContain('Pedir lo mismo');
    expect(row(orderOf())).toContain('Ver seguimiento');
  });
});

describe('refreshing the follow-up', () => {
  it('says when it was last read and, offline, that it is an old copy', () => {
    const online = textOf(html(<RefreshLine seenAt={AT} isOffline={false} onReload={() => {}} />));
    const offline = textOf(html(<RefreshLine seenAt={AT} isOffline onReload={() => {}} />));

    expect(online).toMatch(/Actualizar\s*Actualizado 12:00/);
    expect(online).not.toContain('Sin conexión');
    expect(offline).toContain('Sin conexión: mostrando lo último que vimos');
  });

  it('marks its offline words as an echo of the strip, which hides them while it is up', () => {
    const markup = html(<RefreshLine seenAt={AT} isOffline onReload={() => {}} />);
    expect(markup).toMatch(/data-offline-echo=""[^>]*>Sin conexión: mostrando lo último que vimos/);
  });
});

describe('an order whose distributor stopped being listed', () => {
  const stand = unlistedDistributor('d1', 'gas-x');

  it('gives no phone nor book, only Hornilla and Indecopi, and says it is not serving', () => {
    const complaints = textOf(html(<OrderComplaints distributor={stand} isListed={false} />));
    const contact = textOf(html(<DistributorContact distributor={stand} isListed={false} />));

    expect(contact).toContain('Esta distribuidora no está atendiendo por Hornilla ahora.');
    expect(contact).not.toMatch(/WhatsApp|Llamar/);
    expect(complaints).toContain('Contacto y reclamos');
    expect(complaints).toContain('Indecopi');
    expect(complaints).not.toContain('Libro de Reclamaciones de');
  });

  it('still lets a pending order be cancelled', () => {
    const cancel = textOf(
      html(<CancelOrder distributor={stand} order={orderOf()} uid="u1" onDone={() => {}} />),
    );

    expect(cancel).toContain('Cancelar pedido');
  });

  it('does not send the customer to call nobody for an order with a driver', () => {
    const assigned = textOf(
      html(
        <CancelOrder
          distributor={stand}
          order={orderOf({ status: 'assigned', driverUid: 'd1' })}
          uid="u1"
          onDone={() => {}}
        />,
      ),
    );

    expect(assigned).toContain('ya no se puede cancelar desde aquí');
  });
});

// User 2026-12-13 (legal review): a product may show an offer the order does not get; the
// summary of the customer says why.
describe('the summary over the cap of offers', () => {
  const NOTE = 'Cada pedido lleva como máximo 3 ofertas distintas: se aplican las que más ahorran.';
  const summary = (isLeftOut: boolean, cause: LeftOutCause = 'offerCap') =>
    textOf(
      html(
        <OrderSummary
          distributor={DISTRIBUTOR}
          products={[]}
          promotions={[]}
          cart={[{ productId: 'p00', saleMode: 'refill', quantity: 1 }]}
          lines={[line({ quantity: 1 })]}
          totalCents={4800}
          leftOut={new Map(isLeftOut ? [['p00:refill', cause]] : [])}
          minutes={null}
          conditionsOpen={false}
          onConditionsToggle={() => undefined}
        >
          {null}
        </OrderSummary>,
      ),
    );

  it('says only the offers that save the most apply, only when some were left out', () => {
    expect(summary(true)).toContain(NOTE);
    expect(summary(false)).not.toContain(NOTE);
  });

  it('names the line that stays at list price', () => {
    const text = 'Sin oferta: el pedido ya tiene 3 ofertas distintas.';
    expect(summary(true)).toContain(text);
    expect(summary(false)).not.toContain(text);
  });

  // User 2026-12-15: the cause is said; a line lost to the limit of lines is not "3 ofertas".
  it('says another thing, and no note by the total, when the lines were the cause', () => {
    const text = summary(true, 'lineCap');
    expect(text).toContain('Sin oferta en esta línea.');
    expect(text).not.toContain(NOTE);
  });

  it('says on the card why the offer does not enter, with the price that is charged', () => {
    const card = (leftOut: LeftOutCause | null) =>
      html(
        <PromotionNote
          product={pricingProduct()}
          saleMode="refill"
          promotion={pricingPromotion()}
          now={PRICING_NOW}
          leftOut={leftOut}
        />,
      );
    expect(textOf(card('offerCap'))).toContain(
      'Esta oferta no entra: tu pedido ya tiene 3 ofertas distintas. Pagas S/ 52.00 cada uno.',
    );
    expect(textOf(card('lineCap'))).toContain(
      'Esta oferta no entra en tu pedido. Pagas S/ 52.00 cada uno.',
    );
    // The seal goes quiet: an offer that does not apply promises no saving.
    expect(card('offerCap')).toContain('text-muted-foreground');
    expect(card(null)).not.toContain('bg-muted text-muted-foreground');
    expect(textOf(card(null))).toContain('Ahorras');
  });
});

// Review before merging phase 4: the form under the summary is replaced when the profile and
// the addresses arrive; the conditions stay as the reader left them (held by the screen).
describe('the folded conditions of the summary', () => {
  const rendered = (conditionsOpen: boolean) =>
    html(
      <OrderSummary
        distributor={DISTRIBUTOR}
        products={[]}
        promotions={[]}
        cart={[{ productId: 'p00', saleMode: 'full', quantity: 1 }]}
        lines={[line({ quantity: 1, saleMode: 'full' })]}
        totalCents={4800}
        minutes={null}
        conditionsOpen={conditionsOpen}
        onConditionsToggle={() => undefined}
      >
        {null}
      </OrderSummary>,
    );

  it('are open exactly when the screen says so', () => {
    expect(count(rendered(true), /<details[^>]* open=""/g)).toBe(1);
    expect(count(rendered(false), /<details[^>]* open=""/g)).toBe(0);
    expect(count(rendered(false), /<details/g)).toBe(1);
  });
});
