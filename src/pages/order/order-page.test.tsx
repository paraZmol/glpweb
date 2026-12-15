import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicDistributorOf } from '../../../tests/support/account-fixtures';
import { count, renderStatic, tags, textOf } from '../../../tests/support/render-static';
import { PublicShell } from '../../components/layout/public-shell';
import type { Product } from '../../domain/catalog/product';
import { ROUTES } from '../../lib/routes';
import { OrderPage } from './order-page';
import { OrderScreen } from './order-screen';

const NOW = new Date(0);
const product = (id: string, refill: number, full: number | null): Product => ({
  id,
  brand: 'Marca Uno',
  brandColor: '#1757d6',
  weightKg: 10,
  name: 'Balón 10 kg',
  refillPriceCents: refill,
  fullPriceCents: full,
  currency: 'PEN',
  active: true,
  sortOrder: 0,
  createdAt: NOW,
  updatedAt: NOW,
});
const PRODUCTS = [product('p00', 4800, 17500), product('p01', 3800, null)];
const AT = '/d/gas-demo-norte/pedir';

function openPage(): string {
  return renderStatic(<OrderPage />, { path: ROUTES.order, at: AT, shell: <PublicShell /> });
}

function screen(search = ''): string {
  return renderStatic(
    <OrderScreen distributor={publicDistributorOf({})} products={PRODUCTS} promotions={[]} />,
    {
      path: ROUTES.order,
      at: `${AT}${search}`,
      shell: <PublicShell />,
    },
  );
}

afterEach(() => vi.unstubAllEnvs());

describe('the order route while ordering is closed', () => {
  it('says so in neutral words and shows no form, whatever the address typed', () => {
    vi.stubEnv('VITE_ORDERS_OPEN', 'false');
    const html = openPage();

    expect(textOf(html)).toContain('Los pedidos todavía no están abiertos.');
    expect(textOf(html)).toContain('se abre cuando se cumplan los requisitos de lanzamiento');
    expect(count(html, /<h1\b/)).toBe(1);
    expect(html).not.toContain('Hacer pedido');
    expect(html).not.toContain('aria-label="Cargando tu pedido"');
  });

  it('stays closed for a build that is not the emulators one, even when asked', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_USE_EMULATORS', 'false');
    vi.stubEnv('VITE_ORDERS_OPEN', 'true');

    expect(textOf(openPage())).toContain('Los pedidos todavía no están abiertos.');
  });
});

describe('the order route while ordering is open', () => {
  it('starts loading the distributor instead of closing', () => {
    vi.stubEnv('VITE_USE_EMULATORS', 'true');
    vi.stubEnv('VITE_ORDERS_OPEN', 'true');
    const html = openPage();

    expect(html).toContain('Cargando tu pedido');
    expect(textOf(html)).not.toContain('todavía no están abiertos');
  });
});

describe('the order form', () => {
  it('says who sells, offers each product with its stepper and keeps one h1', () => {
    const html = screen();
    const text = textOf(html);

    expect(count(html, /<h1\b/)).toBe(1);
    expect(text).toContain('Haz tu pedido.');
    expect(text).toContain('Vende y entrega Gas Demo Norte. Hornilla solo te conecta con ella.');
    expect(count(text, /Agregar Balón 10 kg Marca Uno, recarga/)).toBe(2);
    expect(text).toContain('Todavía no agregaste nada.');
  });

  it('reads what was chosen from the address and shows the total and the notices', () => {
    const text = textOf(screen('?c=p00-refill-2.p00-full-1'));

    expect(text).toContain('2 × Balón 10 kg · Marca Uno');
    expect(text).toContain('1 × Balón 10 kg · Marca Uno Balón completo (incluye envase)');
    expect(text).toContain('S/ 271.00');
    expect(text).toContain('Total a pagar: S/ 271.00. Precio final, con impuestos y reparto.');
    expect(text).toContain('Pagas al recibir, directo a Gas Demo Norte.');
    expect(text).not.toContain('Yape');
    expect(text).toContain(
      'Recarga: entregas un balón vacío por cada balón que recibes. Sin vacío, la entrega puede no completarse.',
    );
    expect(text).toContain('Puedes cancelar sin costo mientras no tengan repartidor.');
    expect(text).toContain(
      'Gas Demo Norte y su repartidor verán tu nombre, celular y dirección para entregarte el pedido.',
    );
    expect(text).toContain('Reclama a Gas Demo Norte:');
  });

  it('says that Hornilla only connects once in the open and once in the conditions', () => {
    const text = textOf(screen('?c=p00-refill-1'));

    expect(count(text, /Hornilla solo te conecta/g)).toBe(2);
  });

  it('shows the refill notice only when the order has a refill', () => {
    expect(textOf(screen('?c=p00-refill-1'))).toContain('Recarga: entregas un balón vacío');
    expect(textOf(screen('?c=p00-full-1'))).not.toContain('Recarga: entregas un balón vacío');
    expect(textOf(screen())).not.toContain('Recarga: entregas un balón vacío');
  });

  it('folds the conditions in a closed native details, with their text in the page', () => {
    const html = screen('?c=p00-full-1');
    const details = tags(html, 'details')[0] ?? '';

    expect(details).not.toBe('');
    expect(details).not.toContain('open');
    expect(textOf(html)).toContain('Condiciones del pedido: balón completo y tus datos');
    expect(textOf(html)).toContain('Balón completo: incluye el envase.');
    expect(textOf(html)).toContain(
      'Su repartidor ve tus datos solo cuando el pedido pasa a ser suyo',
    );
    expect(textOf(html)).toContain('Hornilla solo te conecta con la distribuidora: no cobra');
  });

  it('names the conditions without the full cylinder when there is none', () => {
    const text = textOf(screen('?c=p00-refill-1'));

    expect(text).toContain('Condiciones del pedido y tus datos');
    expect(text).not.toContain('Balón completo: incluye el envase.');
  });

  it('puts the claims after the button and the total bar leads to the summary', () => {
    const text = textOf(screen('?c=p00-refill-1'));

    expect(text.indexOf('Hacer pedido')).toBeLessThan(text.indexOf('Reclama a Gas Demo Norte:'));
    expect(text).toContain('Ver resumen');
    expect(text).not.toContain('Revisar y pedir');
  });

  it('says it when the cylinders of the order reach the limit, and not before', () => {
    expect(textOf(screen('?c=p00-refill-3'))).toContain(
      'Llegaste al máximo (3 balones por pedido)',
    );
    expect(textOf(screen('?c=p00-refill-2'))).not.toContain('Llegaste al máximo');
  });

  it('ignores whatever in the address is not on sale or does not make sense', () => {
    const text = textOf(screen('?c=zz-refill-3.p01-full-1.basura'));

    expect(text).toContain('Todavía no agregaste nada.');
  });

  it('does not offer the order to a visitor whose session is still loading', () => {
    const html = screen('?c=p00-refill-1');

    expect(tags(html, 'button').some((tag) => tag.includes('disabled'))).toBe(true);
    expect(textOf(html)).toContain('Hacer pedido');
  });
});
