import { describe, expect, it } from 'vitest';
import { APP_AREAS } from '@/domain/auth/access';
import {
  AREA_HOME,
  destinationOf,
  destinationState,
  customerOrderPath,
  customerOrdersPath,
  distributorPath,
  leadsTo,
  orderPath,
  platformListingPath,
  registerPathFrom,
  ROUTES,
  safeReturnPath,
  screenKeyOf,
  signInPathFrom,
  transitionDirection,
  withFragment,
} from './routes';

describe('routes', () => {
  it('has a different path for every screen', () => {
    const paths = Object.values(ROUTES);

    expect(new Set(paths).size).toBe(paths.length);
  });

  // PLAN 2.5
  it('builds the public path of a distributor from its slug', () => {
    expect(distributorPath('gas-demo-norte')).toBe('/d/gas-demo-norte');
    expect(distributorPath('a/b?c')).toBe('/d/a%2Fb%3Fc');
  });

  it('gives every area a home', () => {
    expect(Object.keys(AREA_HOME).sort()).toEqual([...APP_AREAS].sort());
  });
});

describe('safeReturnPath', () => {
  it.each(['/central', '/cuenta', '/d/gas-demo?peso=10', '/pedidos#ultimo', '/'])(
    'keeps the internal path %j',
    (path) => {
      expect(safeReturnPath(path)).toBe(path);
    },
  );

  it.each([
    null,
    undefined,
    '',
    'central',
    '//evil.example.com',
    '/\\evil.example.com',
    '/ruta\\evil',
    'https://evil.example.com',
    'javascript:alert(1)',
    ' /central',
    '/central\n/otra',
    '/ingresar',
    '/ingresar?desde=/central',
    '/registro',
  ])('refuses %j', (path) => {
    expect(safeReturnPath(path)).toBeNull();
  });
});

describe('signInPathFrom', () => {
  it('remembers where the visitor was going', () => {
    expect(signInPathFrom('/central')).toBe('/ingresar?desde=%2Fcentral');
    expect(signInPathFrom('/pedidos?estado=hoy')).toBe('/ingresar?desde=%2Fpedidos%3Festado%3Dhoy');
  });

  it.each(['/', '//evil.example.com', '/ingresar'])('adds nothing for %j', (from) => {
    expect(signInPathFrom(from)).toBe('/ingresar');
  });
});

describe('transitionDirection', () => {
  it.each([
    ['/pedidos', '/pedidos/1047', 'forward'],
    ['/pedidos/1047', '/pedidos', 'back'],
    ['/ingresar', '/registro', 'fade'],
    ['/inicio', '/pedidos', 'fade'],
    ['/inicio', '/cuenta', 'fade'],
    ['/central', '/central/catalogo', 'fade'],
    ['/central/catalogo', '/central', 'fade'],
    ['/reparto', '/reparto/catalogo', 'fade'],
    ['/', '/d/gas-demo-norte', 'forward'],
    ['/d/gas-demo-norte', '/', 'back'],
    ['/inicio', '/d/gas-demo-norte', 'forward'],
    ['/cuenta', '/d/gas-demo-norte', 'fade'],
    ['/', '/ingresar', 'fade'],
    ['/ingresar', '/', 'fade'],
    ['/pedidos', '/pedidos-antiguos', 'fade'],
    ['/central', '/central', 'fade'],
  ])('%s → %s is %s', (from, to, expected) => {
    expect(transitionDirection(from, to)).toBe(expected);
  });
});

// B3 (role-walker 2026-10-12): the platform list and the distributor open over it are one
// screen, so what "Cargar más" loaded is still there after opening one.
describe('screenKeyOf', () => {
  it.each([
    ['/plataforma', '/plataforma'],
    ['/plataforma/altas/abcdefghij0123456789', '/plataforma'],
    ['/central', '/central'],
    ['/central/ficha', '/central/ficha'],
    ['/d/gas-demo-norte', '/d/gas-demo-norte'],
  ])('%s belongs to the screen %s', (pathname, expected) => {
    expect(screenKeyOf(pathname)).toBe(expected);
  });
});

// PLAN 2.11: where a visitor was going survives the registration and both pending steps.
describe('registerPathFrom', () => {
  it('keeps the destination of whoever was asked to sign in on the way somewhere', () => {
    expect(registerPathFrom('/distribuidora/nueva')).toBe(
      '/registro?desde=%2Fdistribuidora%2Fnueva',
    );
  });

  it.each([null, undefined, '', '/', '//evil.example', 'https://evil.example', '/ingresar'])(
    'is the plain registration for %j',
    (from) => {
      expect(registerPathFrom(from)).toBe('/registro');
    },
  );
});

describe('destination carried through the pending steps', () => {
  it('travels as navigation state and is read back', () => {
    const state = destinationState('/distribuidora/nueva');

    expect(state).toEqual({ after: '/distribuidora/nueva' });
    expect(destinationOf({ justFounded: true, ...state })).toBe('/distribuidora/nueva');
  });

  it.each(['/aceptar-terminos', '/app', '/', '/registro', '/ingresar', null, undefined])(
    'has nothing to carry for %j',
    (from) => {
      expect(destinationState(from)).toBeUndefined();
    },
  );

  it.each([
    null,
    undefined,
    'texto',
    {},
    { after: 7 },
    { after: '//evil.example/x' },
    { after: 'https://evil.example' },
    { after: '/\\evil.example' },
    { after: '/aceptar-terminos' },
  ])('distrusts a state it did not write: %j', (state) => {
    expect(destinationOf(state)).toBeNull();
  });
});

describe('paths of the screens of PLAN 2.11', () => {
  it('builds the review of a listing and treats it as a detail of the platform home', () => {
    expect(platformListingPath('abc123')).toBe('/plataforma/altas/abc123');
    expect(transitionDirection(ROUTES.platformHome, platformListingPath('abc123'))).toBe('forward');
    expect(transitionDirection(ROUTES.officeProfile, ROUTES.officeHome)).toBe('back');
  });
});

// PLAN 3.2: the code of an invitation travels in the fragment and must survive the sign-in and
// the terms step without ever going into a query string (which reaches the server).
describe('fragment carried through the sign-in', () => {
  const FRAGMENT = '#d=seed-dist-a&c=SeedInviteA000000001';

  it('puts the fragment after the whole address, never inside `desde`', () => {
    const path = withFragment(signInPathFrom(ROUTES.join), FRAGMENT);

    expect(path).toBe(`/ingresar?desde=%2Funirme${FRAGMENT}`);
    expect(new URL(path, 'https://example.com').search).not.toContain('SeedInvite');
  });

  it.each([
    ['', '/unirme'],
    ['#', '/unirme'],
    ['d=x&c=y', '/unirme#d=x&c=y'],
  ])('reads %j as the fragment of /unirme → %s', (hash, expected) => {
    expect(withFragment(ROUTES.join, hash)).toBe(expected);
  });

  it('keeps the fragment of the destination through the terms step', () => {
    const state = destinationState(withFragment(ROUTES.join, FRAGMENT));

    expect(destinationOf(state)).toBe(`/unirme${FRAGMENT}`);
  });
});

// security-auditor 2026-12-28: a session lost in another tab puts the invitation back only on its way.
describe('leadsTo', () => {
  it.each([
    ['/unirme', '', true],
    ['/ingresar', '?desde=%2Funirme', true],
    ['/', '', false],
    ['/ingresar', '', false],
    ['/ingresar', '?desde=%2Finicio', false],
    ['/ingresar', '?desde=%2F%2Fevil.example%2Funirme', false],
  ])('%s%s leads to /unirme: %s', (pathname, search, expected) => {
    expect(leadsTo(ROUTES.join, { pathname, search })).toBe(expected);
  });
});

describe('order paths', () => {
  it('builds the form, the list and one order with the distributor in the query', () => {
    expect(orderPath('gas-demo')).toBe('/d/gas-demo/pedir');
    expect(orderPath('gas-demo', 'p00-refill-2')).toBe('/d/gas-demo/pedir?c=p00-refill-2');
    expect(customerOrdersPath('gas-demo')).toBe('/pedidos?d=gas-demo');
    expect(customerOrderPath('a b', 'gas-demo')).toBe('/pedidos/a%20b?d=gas-demo');
  });

  it('keeps the chosen products through sign-in', () => {
    const form = orderPath('gas-demo', 'p00-refill-2.p01-full-1');
    expect(safeReturnPath(form)).toBe(form);
    expect(signInPathFrom(form)).toBe(`/ingresar?desde=${encodeURIComponent(form)}`);
  });

  it('slides from the public page into the form and back', () => {
    expect(transitionDirection('/d/gas-demo', '/d/gas-demo/pedir')).toBe('forward');
    expect(transitionDirection('/d/gas-demo/pedir', '/d/gas-demo')).toBe('back');
  });
});
