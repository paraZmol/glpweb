import { describe, expect, it } from 'vitest';
import { CONTACT, lineOf, orderOf } from '../../../tests/support/order-fixtures';
import { count, renderStatic, textOf } from '../../../tests/support/render-static';
import { HELPER, shift, TRUCK, MOTO } from '../../domain/shifts/test-fixtures';
import { product } from '../../domain/orders/test-fixtures';
import { AddressBlock } from './address-block';
import { CallCentral } from './call-central';
import { CustomerBlock } from './customer-block';
import { LostOrder } from './lost-order';
import { DeliveryAction } from './delivery-action';
import { HelperChoice } from './helper-choice';
import { LoadFields } from './load-fields';
import { OrderLines } from './order-lines';
import { PaymentPanel } from './payment-panel';
import { PendingCard } from './pending-card';
import { ShiftCard } from './shift-card';
import { VehicleChoice } from './vehicle-choice';

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });
const NOW = new Date('2026-11-20T17:04:00Z');
const PLANT = { lat: -12.05, lng: -77.04 };
const PRODUCTS = [product('p00'), product('p01', { name: 'Balón 5 kg', brand: 'Marca Dos' })];

describe('PendingCard (PLAN §11, user 2026-11-22 (d): no person before accepting)', () => {
  const order = orderOf({
    lines: [lineOf({ quantity: 2 }), lineOf({ productId: 'p01', saleMode: 'full' })],
  });
  const card = (onAccept: (() => void) | null = () => {}) =>
    html(
      <PendingCard
        order={order}
        plant={PLANT}
        now={NOW}
        onAccept={onAccept}
        isAccepting={false}
        isLocked={false}
      />,
    );

  it('shows products, zone distance, promise, age and the total, and says where the address is', () => {
    const text = textOf(card());
    expect(text).toContain('2 × Balón 10 kg · Marca Uno');
    expect(text).toContain('Zona a unos 1,1 km de la planta');
    expect(text).toContain('La dirección exacta la ves cuando aceptes.');
    expect(text).toContain('Prometido en 25 min · pedido hace 4 min');
    expect(text).toContain('S/ 96.00');
  });

  it('never carries a name, a phone or an address', () => {
    const markup = card();
    expect(markup).not.toContain(CONTACT.customerName);
    expect(markup).not.toContain(CONTACT.customerPhone);
    expect(markup).not.toContain(CONTACT.address.line);
  });

  it('says the order is theirs until delivered, next to the button', () => {
    expect(textOf(card())).toContain('Al aceptar, el pedido es tuyo hasta entregarlo.');
    expect(textOf(card(null))).not.toContain('Al aceptar');
  });

  it('disables "Aceptar" with the reason when the load cannot cover the order', () => {
    const markup = html(
      <PendingCard
        order={order}
        plant={PLANT}
        now={NOW}
        onAccept={() => {}}
        isAccepting={false}
        isLocked={false}
        shortage="Te faltan 1 balón de Balón 10 kg: tu carga no alcanza para todo el pedido."
      />,
    );
    expect(textOf(markup)).toContain('Te faltan 1 balón de Balón 10 kg');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*aria-describedby="[^"]+"[^>]*>[^]*Aceptar/);
  });

  it('has an "Aceptar" button, and none when the distributor is read-only', () => {
    expect(count(card(), /Aceptar/)).toBeGreaterThan(0);
    expect(textOf(card(null))).not.toContain('Aceptar');
  });
});

describe('what the driver reads of the order it carries', () => {
  it('writes the address, the reference and a "Cómo llegar" link built from the pin only', () => {
    const markup = html(<AddressBlock address={CONTACT.address} />);
    expect(textOf(markup)).toContain('Calle Uno 123');
    expect(textOf(markup)).toContain('Referencia: Portón verde');
    expect(markup).toContain(
      'href="https://www.google.com/maps/dir/?api=1&amp;destination=-12.040100,-77.040200&amp;travelmode=driving"',
    );
    expect(markup).toContain('rel="noopener noreferrer"');
  });

  // PLAN 4.9: the point saved at the door of a phone order, when it is not the pin of the order.
  it('adds the way to the saved point only when it is somewhere else than the pin', () => {
    const away = { lat: CONTACT.address.point.lat + 0.001, lng: CONTACT.address.point.lng };
    const near = { lat: CONTACT.address.point.lat + 0.00005, lng: CONTACT.address.point.lng };
    const withSaved = (savedPoint: typeof away | null) =>
      textOf(html(<AddressBlock address={CONTACT.address} savedPoint={savedPoint} />));
    expect(withSaved(away)).toContain('Ir al punto guardado');
    expect(withSaved(near)).not.toContain('punto guardado');
    expect(withSaved(null)).not.toContain('punto guardado');
  });

  it('offers to call and to write on WhatsApp with the validated number', () => {
    const markup = html(<CustomerBlock contact={CONTACT} distributorName="Gas Demo Norte" />);
    expect(textOf(markup)).toContain('900 000 001');
    expect(markup).toContain('href="tel:+51900000001"');
    expect(markup).toContain('href="https://wa.me/51900000001?text=');
  });

  // PLAN 4.2: the driver charges the frozen total; the badge says why a line is below the list.
  it('marks the lines with a promotion and charges the frozen total', () => {
    const lines = [
      lineOf({ quantity: 1, promotionId: 'o01' }),
      lineOf({ quantity: 1, unitPriceCents: 0, discountCents: 4800, promotionId: 'o01' }),
      lineOf({ productId: 'p01', quantity: 1 }),
    ];
    const text = textOf(html(<OrderLines order={orderOf({ lines, totalCents: 9600 })} />));

    expect(text).toContain('Gratis');
    expect(text).not.toContain('Oferta');
    expect(text).toContain('S/ 96.00');
    expect(text).toContain('(3 balones)');
  });

  // PLAN 4.2 (user 2026-12-13): the driver reads which offer it was, frozen in the line.
  it('names the promotion frozen in a line, and only «Oferta» in an older order', () => {
    const named = lineOf({
      unitPriceCents: 4200,
      discountCents: 1200,
      promotionId: 'o00',
      promotionTitle: 'Semana del gas',
    });
    const older = { ...named, promotionTitle: null };
    const textWith = (line: typeof named) =>
      textOf(html(<OrderLines order={orderOf({ lines: [line], totalCents: 8400 })} />));

    expect(textWith(named)).toContain('Semana del gas');
    expect(textWith(older)).toContain('Oferta');
    expect(textWith(older)).not.toContain('Semana del gas');
  });

  it('links nothing from a phone that is not a mobile number', () => {
    const markup = html(
      <CustomerBlock
        contact={{ customerName: 'Z. Prueba', customerPhone: 'no es un número' }}
        distributorName="Gas"
      />,
    );
    expect(markup).not.toContain('tel:');
    expect(markup).not.toContain('wa.me');
  });
});

const YAPE: { phone: string | null; distributorName: string } = {
  phone: '900000019',
  distributorName: 'Gas Demo Norte',
};
const NO_YAPE = { phone: null, distributorName: 'Gas Demo Norte' };

describe('DeliveryAction', () => {
  const action = (
    status: 'assigned' | 'onTheWay' | 'arrived',
    blockedBy: string | null = null,
    arrivedAt: Date | null = null,
    { refusedAt = null, yapePlin = YAPE }: { refusedAt?: Date | null; yapePlin?: typeof YAPE } = {},
  ) =>
    html(
      <DeliveryAction
        order={orderOf({ status, driverUid: 'd1', arrivedAt })}
        yapePlin={yapePlin}
        move={status === 'assigned' ? 'onTheWay' : status === 'onTheWay' ? 'arrived' : 'delivered'}
        blockedBy={blockedBy}
        refusedAt={refusedAt}
        isRunning={false}
        error={null}
        onAdvance={() => {}}
        onDeliver={() => {}}
      />,
    );

  it.each([
    ['assigned', 'Voy en camino'],
    ['onTheWay', 'Llegué'],
    ['arrived', 'Entregado · S/ 96.00'],
  ] as const)('after %s the one button says "%s"', (status, label) => {
    expect(textOf(action(status))).toContain(label);
  });

  // ux-reviewer (2026-12-28): on two lines "· S/ 50.00" opened the second one, read as a bullet.
  it('says "Entregado · S/ 96.00" as one sentence and draws the amount whole after its dot', () => {
    const markup = action('arrived');
    expect(markup).toContain('<span class="sr-only">Entregado · S/ 96.00</span>');
    expect(markup).toMatch(
      /<span class="whitespace-nowrap"><span data-dot=""[^>]*>·<\/span>S\/ 96\.00/,
    );
  });

  it('asks how it was paid before delivering, with the button waiting for a choice', () => {
    const markup = action('arrived');
    expect(textOf(markup)).toContain('¿Cómo pagó S/ 96.00?');
    expect(count(markup, /role="radio"/)).toBe(3);
    expect(markup).not.toContain('aria-checked="true"');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>[^]*Entregado · S\/ 96\.00/);
  });

  // PLAN §11 (2026-12-16): without the distributor's number only cash closes a delivery.
  it('offers only cash, already chosen, at a distributor with no Yape/Plin number', () => {
    const markup = action('arrived', null, null, { yapePlin: NO_YAPE });
    expect(count(markup, /role="radio"/)).toBe(1);
    expect(markup).toMatch(/role="radio" aria-checked="true"[^>]*>[^]*?Efectivo/);
    expect(markup).not.toMatch(/>(Yape|Plin)</);
    expect(textOf(markup)).toContain(
      'Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.',
    );
    expect(textOf(markup)).toContain('¿Con cuánto pagó?');
    expect(textOf(markup)).toContain('Escribe con cuánto pagó para entregar');
  });

  it('keeps the button, disabled, with the reason next to it and described by it', () => {
    const markup = action('onTheWay', 'Sin conexión: no se puede marcar todavía');
    expect(textOf(markup)).toContain('Sin conexión: no se puede marcar todavía');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*aria-describedby="[^"]+"[^>]*>[^]*Llegué/);
  });

  it('shows the payment, the total and the button offline, with the reason', () => {
    const markup = action('arrived', 'Sin conexión: no se puede marcar todavía');
    expect(textOf(markup)).toContain('¿Cómo pagó S/ 96.00?');
    expect(textOf(markup)).toContain('Sin conexión: no se puede marcar todavía');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>[^]*Entregado · S\/ 96\.00/);
  });

  it('says what is missing to deliver, tied to the button', () => {
    const markup = action('arrived');
    expect(textOf(markup)).toContain('Elige cómo pagó para entregar');
    expect(markup).toMatch(/aria-describedby="[^"]+"/);
  });

  // ux-reviewer (2026-12-28): at 360 px the payment sits screens above the bar of "Entregado".
  it('turns the missing payment into "Ir al cobro", the reason still describing "Entregado"', () => {
    const markup = action('arrived');
    expect(markup).toMatch(/<button[^>]*aria-labelledby="[^"]+"[^>]*>[^]*Ir al cobro/);
    const hint = /<span id="([^"]+)"[^>]*>Elige cómo pagó para entregar<\/span>/.exec(markup);
    expect(hint).not.toBeNull();
    expect(markup).toMatch(new RegExp(`aria-describedby="${hint?.[1]}"[^>]*>[^]*Entregado`));
  });

  // role-walker (2026-12-28): it leads to what is missing, the ways or, once cash, the amount.
  it('marks what "Ir al cobro" brings into view: the ways, or the amount once cash is chosen', () => {
    expect(action('arrived')).toMatch(/role="radiogroup"[^>]*data-payment-fix="true"/);
    const cashOnly = action('arrived', null, null, { yapePlin: NO_YAPE });
    expect(cashOnly).not.toMatch(/role="radiogroup"[^>]*data-payment-fix/);
    expect(cashOnly).toMatch(/data-payment-fix="true"[^>]*>[^]*?¿Con cuánto pagó\?/);
  });

  it('offers no "Ir al cobro" while it waits the 30 s or nothing can be pressed', () => {
    expect(textOf(action('arrived', null, new Date(Date.now() - 10_000)))).not.toContain(
      'Ir al cobro',
    );
    expect(textOf(action('arrived', 'Sin conexión: no se puede marcar todavía'))).not.toContain(
      'Ir al cobro',
    );
  });

  it('writes no hint on the steps that need no payment', () => {
    expect(textOf(action('assigned'))).not.toContain('Elige cómo pagó');
  });

  // PLAN 5.4: 30 s between "Ya llegué" and "Entregado", counted from the stored arrival.
  it('waits with a countdown right after arriving, the button disabled and described', () => {
    const markup = action('arrived', null, new Date(Date.now() - 10_000));
    const text = textOf(markup);
    expect(text).toMatch(
      /Marca la entrega cuando el cliente ya tenga su balón\. Se activa en (19|20) s\./,
    );
    expect(markup).toContain('role="timer"');
    // Focusable while it waits (a11y), yet not pressable: aria-disabled, not the native attribute.
    expect(markup).toMatch(
      /<button(?![^>]* disabled="")[^>]*aria-disabled="true"[^>]*aria-describedby="[^"]+"[^>]*>[^]*Entregado en (19|20) s/,
    );
    // The end is said once, politely: the live line starts empty.
    expect(markup).toMatch(/<p aria-live="polite" class="sr-only"><\/p>/);
  });

  // field-tester (2026-12-16): a phone with the wrong time never waits more than the 30 s.
  it('waits no more than 30 s when the phone clock runs behind the stored arrival', () => {
    const text = textOf(action('arrived', null, new Date(Date.now() + 180_000)));
    expect(text).toMatch(/Entregado en (29|30) s/);
  });

  it('waits again from a "too soon" refusal (a phone clock ahead of the server)', () => {
    const refusedAt = new Date(Date.now() - 5_000);
    const text = textOf(action('arrived', null, new Date(Date.now() - 60_000), { refusedAt }));
    expect(text).toMatch(/Entregado en (24|25) s/);
  });

  it('shows no countdown once the wait is over, and the button says the total again', () => {
    const markup = action('arrived', null, new Date(Date.now() - 60_000));
    const text = textOf(markup);
    expect(text).not.toContain('Se activa en');
    expect(text).toContain('Elige cómo pagó para entregar');
    expect(text).toContain('Entregado · S/ 96.00');
  });
});

describe('PaymentPanel', () => {
  const panel = (method: 'cash' | 'yape' | null, paidWith = '', yapePlin = YAPE) =>
    textOf(
      html(
        <PaymentPanel
          totalCents={4800}
          currency="PEN"
          yapePlin={yapePlin}
          method={method}
          paidWith={paidWith}
          onMethod={() => {}}
          onPaidWith={() => {}}
        />,
      ),
    );

  it('offers the total and the bills for cash, and the change it works out', () => {
    const text = panel('cash', '50');
    expect(text).toContain('Justo');
    expect(text).toContain('S/ 100.00');
    expect(text).toContain('Vuelto: S/ 2.00');
  });

  // ui-system: every press of the driver is 56 px, the amount shortcuts too.
  it('gives the amount shortcuts the 56 px of the driver', () => {
    const markup = html(
      <PaymentPanel
        totalCents={4800}
        currency="PEN"
        yapePlin={YAPE}
        method="cash"
        paidWith=""
        onMethod={() => {}}
        onPaidWith={() => {}}
      />,
    );
    for (const name of ['Justo', 'S/ 100.00', 'S/ 200.00']) {
      expect(markup).toMatch(new RegExp(`<button[^>]*min-h-14[^>]*>${name.replace('/', '\\/')}<`));
    }
    expect(markup).not.toContain('min-h-12');
  });

  it('does not fill the amount in beforehand and writes the "S/" in the field', () => {
    const markup = html(
      <PaymentPanel
        totalCents={4800}
        currency="PEN"
        yapePlin={YAPE}
        method="cash"
        paidWith=""
        onMethod={() => {}}
        onPaidWith={() => {}}
      />,
    );
    expect(markup).toMatch(/<input[^>]*value=""/);
    expect(textOf(markup).trimEnd().endsWith('S/')).toBe(true);
  });

  // avisos-pedidos §9.2 (PLAN 5.4).
  it('shows the Yape/Plin number of the distributor for Yape, and no cash fields', () => {
    const text = panel('yape');
    expect(text).toContain('Yape o Plin al 900 000 019 (de Gas Demo Norte).');
    expect(text).toContain(
      'Confirma en tu celular que el pago llegó antes de marcarlo como pagado.',
    );
    expect(text).not.toContain('¿Con cuánto pagó?');
  });

  it('says the distributor gave no number when it has none, and offers only cash', () => {
    const text = panel('cash', '', NO_YAPE);
    expect(text).toContain(
      'Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.',
    );
    expect(text).not.toContain('Yape o Plin al');
    expect(text).not.toMatch(/Yape(?! o Plin)|(?<!Yape o )Plin/);
    expect(text).toContain('¿Con cuánto pagó?');
  });

  it('says how much is missing, or that the change is too much, instead of a change', () => {
    expect(panel('cash', '40')).toContain('No alcanza: faltan S/ 8.00.');
    const absurd = panel('cash', '9999');
    expect(absurd).toContain('Revisa el monto: con S/ 9,999.00 el vuelto pasa de S/ 200.00.');
    expect(absurd).not.toContain('Vuelto:');
  });

  it('shows no Yape/Plin line while paying in cash', () => {
    expect(panel('cash', '50')).not.toContain('Yape o Plin al');
  });
});

describe('ShiftCard', () => {
  it('says why a shift was not approved', () => {
    const text = textOf(
      html(
        <ShiftCard
          shift={shift({
            status: 'rejected',
            approvedLoad: null,
            rejectionNote: 'Falta stock en planta',
          })}
          products={PRODUCTS}
        />,
      ),
    );
    expect(text).toContain('La central no aprobó tu salida.');
    expect(text).toContain('Motivo Falta stock en planta');
  });

  it('shows the approved load, and says when the office counted another', () => {
    const text = textOf(
      html(
        <ShiftCard
          shift={shift({
            approvedLoad: { p00: 5, p01: 2 },
            helper: { helperId: 'h00', name: 'P. Ayudante' },
          })}
          products={PRODUCTS}
        />,
      ),
    );
    expect(text).toContain('Carga aprobada');
    expect(text).toContain('Balón 10 kg · Marca Uno 5');
    expect(text).toContain('con P. Ayudante');
    expect(text).toContain('La central contó otras cantidades');
  });

  it('shows the declared load while it waits', () => {
    const text = textOf(
      html(
        <ShiftCard
          shift={shift({ status: 'requested', approvedLoad: null })}
          products={PRODUCTS}
        />,
      ),
    );
    expect(text).toContain('Esperando que la central apruebe tu salida.');
    expect(text).toContain('Carga que declaraste');
  });
});

describe('the form that opens a shift', () => {
  it('lists the vehicles as radios with what each carries', () => {
    const markup = html(<VehicleChoice vehicles={[MOTO, TRUCK]} value="v00" onChange={() => {}} />);
    expect(count(markup, /role="radio"/)).toBe(2);
    expect(markup).toContain('aria-checked="true"');
    expect(textOf(markup)).toContain('Lleva hasta 120 balones');
  });

  it('offers "Sin ayudante" first and one choice per helper', () => {
    const markup = html(<HelperChoice helpers={[HELPER]} value={null} onChange={() => {}} />);
    expect(textOf(markup)).toContain('Sin ayudante P. Ayudante');
  });

  it('counts what was typed against the capacity of the vehicle', () => {
    const text = textOf(
      html(
        <LoadFields
          products={PRODUCTS}
          load={{ p00: '10', p01: '5' }}
          capacity={120}
          onChange={() => {}}
        />,
      ),
    );
    expect(text).toContain('15 balones de 2 productos · el vehículo lleva hasta 120');
    expect(text).toContain('Hasta 6 productos');
  });
});

describe('CallCentral and LostOrder', () => {
  it('links the public phone of the distributor, and nothing for one that is not valid', () => {
    expect(html(<CallCentral phone="900000011" />)).toContain('href="tel:+51900000011"');
    expect(textOf(html(<CallCentral phone="900000011" />))).toContain('Llamar a la central');
    expect(html(<CallCentral phone="no es un número" />)).not.toContain('tel:');
  });

  it('tells the order is no longer theirs, offers the call and the way back', () => {
    const markup = html(<LostOrder centralPhone="900000011" onBack={() => {}} />);
    expect(textOf(markup)).toContain('Este pedido ya no es tuyo: la central lo cambió.');
    expect(markup).toContain('tel:+51900000011');
    expect(textOf(markup)).toContain('Volver a los pendientes');
  });
});
