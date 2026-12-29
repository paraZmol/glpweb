import { describe, expect, it } from 'vitest';
import {
  accountOf,
  memberOf,
  PROFILE,
  SESSION,
  workingAs,
} from '../../tests/support/account-fixtures';
import { count, renderStatic, tags, textOf } from '../../tests/support/render-static';
import { AppShell } from '../components/layout/app-shell';
import { GateShell } from '../components/layout/gate-shell';
import type { AppArea } from '../domain/auth/access';
import { AREA_HOME, JUST_FOUNDED_STATE, ROUTES } from '../lib/routes';
import { AcceptTermsPage } from './account/accept-terms';
import { AccountPage } from './customer/account';
import { CustomerHomePage } from './customer/home';
import { CustomerOrdersPage } from './customer/orders';
import { DriverHomePage } from './driver/home';
import { OfficeHomePage } from './office/home';
import { PlatformHomePage } from './platform/home';

const reload = () => {};
const READY_OWNER = workingAs([memberOf('owner')]) as Extract<
  ReturnType<typeof workingAs>,
  { status: 'ready' }
>;
const OWNER = accountOf({ current: READY_OWNER });
const DRIVER = accountOf({ current: workingAs([memberOf('driver')]) });

function inArea(
  area: AppArea,
  page: React.ReactElement,
  account = accountOf(),
  path = AREA_HOME[area],
) {
  return renderStatic(page, { path, shell: <AppShell area={area} />, account });
}

const inGate = (page: React.ReactElement, path: string, account = accountOf()) =>
  renderStatic(page, { path, shell: <GateShell />, account });

describe('pending step of an account (PLAN 2.1, 2.7)', () => {
  const FRESH = accountOf({
    profile: { status: 'ready', data: { profile: null, needsTermsAcceptance: true }, reload },
  });
  const named = (html: string, name: string) =>
    tags(html, 'input').find((tag) => tag.includes(`name="${name}"`)) ?? '';

  // PLAN 2.11: the profile is created here, so the name and the phone are confirmed here.
  it('asks a new account to confirm its name and phone, with both boxes unticked', () => {
    const html = inGate(<AcceptTermsPage />, ROUTES.acceptTerms, FRESH);
    const inputs = tags(html, 'input');
    const boxes = inputs.filter((tag) => tag.includes('type="checkbox"'));

    expect(textOf(html)).toContain('Un paso antes de empezar.');
    expect(inputs.map((tag) => /name="([^"]+)"/.exec(tag)?.[1])).toEqual([
      'displayName',
      'phone',
      'acceptTerms',
      'acceptPrivacy',
    ]);
    // What the session knows (the name Google gave, or the one typed when registering).
    expect(named(html, 'displayName')).toContain(`value="${SESSION.displayName}"`);
    expect(named(html, 'phone')).toContain('value=""');
    expect(boxes).toHaveLength(2);
    expect(boxes.some((box) => box.includes(' checked=""'))).toBe(false);
    expect(textOf(html)).toContain('Aceptar y continuar');
    expect(textOf(html)).toContain('Cerrar sesión');
  });

  it('asks an account that already has a profile only for the two boxes', () => {
    const html = inGate(<AcceptTermsPage />, ROUTES.acceptTerms);

    expect(tags(html, 'input').map((tag) => /name="([^"]+)"/.exec(tag)?.[1])).toEqual([
      'acceptTerms',
      'acceptPrivacy',
    ]);
  });

  it('words the two boxes exactly as the legal review fixed them', () => {
    const text = textOf(inGate(<AcceptTermsPage />, ROUTES.acceptTerms, FRESH)).replaceAll(
      ' (se abre en otra pestaña)',
      '',
    );

    expect(text).toContain(
      'Acepto los Términos y condiciones de Hornilla y declaro que tengo 18 años o más.',
    );
    expect(text).toContain(
      'Leí la Política de privacidad y autorizo a Hornilla a usar mis datos (nombre, correo, celular y, cuando pida, mis direcciones) para crear mi cuenta y gestionar mis pedidos con la distribuidora que elija. Sé que se guardan en servidores de Google fuera del Perú.',
    );
  });

  // PLAN 2.9, 2.11
  it('sums up the terms in four sentences and names the two versions', () => {
    const text = textOf(inGate(<AcceptTermsPage />, ROUTES.acceptTerms, FRESH));

    expect(text).toContain(
      'Pagas directamente a la distribuidora al recibir. Hornilla no cobra tus pedidos ni guarda tu dinero.',
    );
    expect(text).toContain(
      'Si una distribuidora no cumple un precio o una promoción, el reclamo se le hace a ella; Hornilla no responde por esa oferta. Esto no te quita los derechos que la ley te da como consumidor.',
    );
    expect(text).toContain(
      'Términos versión 0.11 y Política de privacidad versión 0.13, preliminares y en revisión.',
    );
  });

  // PLAN 2.11: whoever does not accept always has a real way out.
  it('lets a new account delete itself, and sends an account with data to ask for it', () => {
    const fresh = inGate(<AcceptTermsPage />, ROUTES.acceptTerms, FRESH);
    const renewal = inGate(<AcceptTermsPage />, ROUTES.acceptTerms);
    const contactLinks = (html: string) =>
      tags(html, 'a').filter((tag) => tag.includes('href="/contacto"'));

    expect(textOf(fresh)).toContain('No quiero continuar: eliminar mi cuenta');
    expect(textOf(fresh)).not.toContain('¿Eliminar tu cuenta?');
    expect(contactLinks(fresh)).toHaveLength(0);
    expect(textOf(renewal)).toContain('No acepto: pedir que eliminen mi cuenta');
    expect(textOf(renewal)).not.toContain('eliminar mi cuenta');
    expect(contactLinks(renewal)).toHaveLength(1);
  });

  it('says that only the privacy policy changed when the terms are already accepted', () => {
    const profile = { ...PROFILE, privacy: null };
    const pending = accountOf({
      profile: { status: 'ready', data: { profile, needsTermsAcceptance: true }, reload },
    });

    expect(textOf(inGate(<AcceptTermsPage />, ROUTES.acceptTerms, pending))).toContain(
      'Actualizamos la política de privacidad.',
    );
  });

  it('tells an existing account that the terms changed', () => {
    const outdated = accountOf({
      profile: { status: 'ready', data: { profile: PROFILE, needsTermsAcceptance: true }, reload },
    });

    expect(textOf(inGate(<AcceptTermsPage />, ROUTES.acceptTerms, outdated))).toContain(
      'Actualizamos los términos.',
    );
  });

  it('links the full texts from the terms step, in another tab', () => {
    const html = inGate(<AcceptTermsPage />, ROUTES.acceptTerms);
    const legal = tags(html, 'a').filter((tag) => /href="\/(terminos|privacidad)"/.test(tag));

    expect(legal).toHaveLength(2);
    expect(legal.every((tag) => tag.includes('target="_blank"'))).toBe(true);
  });

  // PLAN 2.1: the name comes from Google, for the person to confirm; nothing was typed before.
  it('offers a new account the name Google gave and an empty phone', () => {
    const html = inGate(<AcceptTermsPage />, ROUTES.acceptTerms, FRESH);

    expect(named(html, 'displayName')).toContain(`value="${SESSION.displayName}"`);
    expect(named(html, 'phone')).toContain('value=""');
    expect(textOf(html)).toContain('Ya ingresaste con Google.');
    expect(textOf(html)).toContain('Cerrar sesión');
  });
});

describe('my account (PLAN 2.1)', () => {
  it('shows name and phone to edit, and the e-mail as read-only', () => {
    const html = inArea('customer', <AccountPage />, accountOf(), ROUTES.account);
    const inputs = tags(html, 'input');
    const named = (name: string) => inputs.find((tag) => tag.includes(`name="${name}"`)) ?? '';

    expect(named('displayName')).toContain('value="Persona Demo"');
    expect(named('phone')).toContain('value=""');
    expect(named('email')).toMatch(/readOnly/i);
    expect(named('email')).toContain(`value="${SESSION.email}"`);
    expect(textOf(html)).toContain('Guardar cambios');
    expect(textOf(html)).toContain('Cerrar sesión');
  });

  // PLAN 2.9
  it('says what signing out erases and where to ask for a deletion or another Google account', () => {
    const html = inArea('customer', <AccountPage />, accountOf(), ROUTES.account);
    const text = textOf(html);

    expect(text).toContain(
      'Al cerrar sesión se borran de este dispositivo tu sesión, lo guardado para usar sin conexión y el último punto desde el que buscaste. El archivo que hayas descargado no se borra.',
    );
    expect(text).toContain(
      'Es el correo de tu cuenta de Google, con la que ingresas. Para eliminar tu cuenta o ingresar con otra cuenta de Google, escribe a Contacto y reclamos',
    );
    expect(tags(html, 'a').filter((tag) => tag.includes('href="/contacto"'))).toHaveLength(2);
  });

  // PLAN 2.2
  it('leads to the sign-up of a distributor', () => {
    const html = inArea('customer', <AccountPage />, accountOf(), ROUTES.account);

    expect(textOf(html)).toContain('¿Tienes una distribuidora de gas?');
    expect(textOf(html)).toContain('Aparece en el buscador cuando Hornilla revisa sus datos.');
    expect(tags(html, 'a').some((tag) => tag.includes('href="/distribuidora/nueva"'))).toBe(true);
  });

  // PLAN 2.11: a sign-up that would be refused is not offered.
  it('does not offer the sign-up to an account that reached the cap', () => {
    const profile = { ...PROFILE, ownedDistributorIds: ['a', 'b', 'c'] };
    const full = accountOf({
      profile: { status: 'ready', data: { profile, needsTermsAcceptance: false }, reload },
    });
    const html = inArea('customer', <AccountPage />, full, ROUTES.account);

    expect(textOf(html)).toContain('Ya registraste 3 distribuidoras.');
    expect(textOf(html)).not.toContain('Registrar mi distribuidora');
    expect(tags(html, 'a').some((tag) => tag.includes('href="/distribuidora/nueva"'))).toBe(false);
  });

  it('does not offer the sign-up to the founder of a read-only distributor', () => {
    const working = workingAs([memberOf('owner')], { status: 'suspended' });
    const blocked = accountOf({
      current: working.status === 'ready' ? { ...working, isWritable: false } : working,
    });
    const html = inArea('customer', <AccountPage />, blocked, ROUTES.account);

    expect(textOf(html)).toContain('Por ahora no puedes registrar otra distribuidora.');
    expect(textOf(html)).not.toContain('Registrar mi distribuidora');
    expect(tags(html, 'a').some((tag) => tag.includes('href="/distribuidora/nueva"'))).toBe(false);
  });

  it('offers the work areas only to an account that has one', () => {
    const customer = textOf(inArea('customer', <AccountPage />, accountOf(), ROUTES.account));
    const owner = inArea('customer', <AccountPage />, OWNER, ROUTES.account);

    expect(customer).not.toContain('Tus espacios de trabajo');
    expect(textOf(owner)).toContain('Tus espacios de trabajo');
    expect(tags(owner, 'a').some((tag) => tag.includes('href="/central"'))).toBe(true);
  });

  // PLAN 10.2b-a: every role that reaches «Tu cuenta» may download its data.
  it('offers the download of the account data to a customer, a driver and an owner', () => {
    for (const account of [accountOf(), DRIVER, OWNER]) {
      const html = inArea('customer', <AccountPage />, account, ROUTES.account);
      const text = textOf(html);

      expect(text).toContain('Copia de tus datos');
      expect(text).toContain('Lo que no trae lo pides como indica la Política de privacidad .');
      expect(text).toContain('Está en un formato técnico (JSON): es para guardarlo o entregarlo');
      expect(text).toContain('Descargar mis datos');
      expect(tags(html, 'a').some((tag) => tag.includes('href="/privacidad"'))).toBe(true);
    }
  });
});

describe('home of each area: an empty state that says what is going on', () => {
  it.each([
    ['customer', <CustomerHomePage key="c" />, accountOf(), 'Dinos dónde y vemos quién llega.'],
    ['driver', <DriverHomePage key="d" />, DRIVER, 'Cargando tu reparto'],
    ['office', <OfficeHomePage key="o" />, OWNER, 'Para atender hoy'],
    // Its list needs the database: the first HTML holds its place (platform-pages.test.tsx); the driver's too.
    ['platform', <PlatformHomePage key="p" />, accountOf(), 'Cargando la lista'],
  ] as const)('%s', (area, page, account, sentence) => {
    const html = inArea(area, page, account);

    expect(count(html, /<h1\b/)).toBe(1);
    expect(textOf(html)).toContain(sentence);
    expect(tags(html, 'a').some((tag) => tag.includes(`href="${ROUTES.account}"`))).toBe(true);
  });

  // B1 (role-walker 2026-10-12): the driver's panel said nothing about a suspension.
  it.each([
    ['suspended', 'Distribuidora suspendida.', 'Hornilla suspendió Gas Demo Norte: está en solo'],
    ['pastDue', 'Distribuidora en solo lectura.', 'Gas Demo Norte está en solo lectura'],
  ] as const)('tells the driver of a %s distributor why nothing arrives', (status, title, why) => {
    const working = workingAs([memberOf('driver')], { status });
    const account = accountOf({
      current: working.status === 'ready' ? { ...working, isWritable: false } : working,
    });
    const text = textOf(inArea('driver', <DriverHomePage />, account));

    expect(text).toContain(title);
    expect(text).toContain(why);
    expect(text).toContain('No depende de ti: avísale a quien es titular de la distribuidora.');
    // The driver cannot fix it: no word about paying, no link to the claims of the owner.
    expect(text).not.toMatch(/regularizar|activar el plan|Contacto y reclamos/);
  });

  it('says nothing about read-only to the driver of a distributor that operates', () => {
    expect(textOf(inArea('driver', <DriverHomePage />, DRIVER))).not.toContain('solo lectura');
  });

  it('greets the customer by first name and draws the cylinder in one colour', () => {
    const html = inArea('customer', <CustomerHomePage />);

    expect(textOf(html)).toContain('Hola, Persona.');
    expect(html).toContain('aria-label="Balón de 10 kg"');
  });

  // PLAN 2.6: the customer home is the finder, inside the app frame.
  it('gives the signed-in customer the same finder as the public home', () => {
    const html = inArea('customer', <CustomerHomePage />);

    expect(textOf(html)).toContain('Entregar en');
    expect(textOf(html)).toContain('Usar mi ubicación');
    expect(tags(html, 'a').some((tag) => tag.includes('href="/distribuidora/nueva"'))).toBe(true);
  });

  // PLAN 2.2 and 3.1: what the owner sees after founding.
  it('lists what is left to set up: the catalogue and the staff are real tasks (PLAN 3.1, 3.2)', () => {
    const html = inArea('office', <OfficeHomePage />, OWNER);
    const text = textOf(html);

    expect(text).toContain('Completa tu distribuidora');
    expect(text).toContain('Carga tu catálogo');
    expect(text).toContain('Suma a tu personal');
    expect(count(html, /Llega pronto/)).toBe(0);
    expect(tags(html, 'a').some((tag) => tag.includes('href="/central/personal"'))).toBe(true);
    expect(text).toContain('Cargar catálogo');
    expect(tags(html, 'a').some((tag) => tag.includes('href="/central/catalogo"'))).toBe(true);
    expect(tags(html, 'a').some((tag) => tag.includes('href="/d/gas-demo-norte"'))).toBe(true);
  });

  it('keeps the set-up list for the owner: the dispatcher does not see it', () => {
    const dispatcher = accountOf({ current: workingAs([memberOf('dispatcher')]) });

    expect(textOf(inArea('office', <OfficeHomePage />, dispatcher))).not.toContain(
      'Completa tu distribuidora',
    );
  });

  // B5 (role-walker 2026-10-12): the welcome is true only while the first review is pending.
  const justFoundedAs = (patch: Partial<Extract<typeof OWNER.current, { status: 'ready' }>>) =>
    textOf(
      renderStatic(<OfficeHomePage />, {
        path: AREA_HOME.office,
        state: JUST_FOUNDED_STATE,
        shell: <AppShell area="office" />,
        account: accountOf({ current: { ...READY_OWNER, ...patch } }),
      }),
    );

  it('welcomes the owner only right after founding, with a way to close it', () => {
    const justFounded = justFoundedAs({ listing: 'inReview' });

    expect(justFounded).toContain('Gas Demo Norte ya está en Hornilla.');
    expect(justFounded).toContain('Entendido');
    expect(textOf(inArea('office', <OfficeHomePage />, OWNER))).not.toContain(
      'ya está en Hornilla',
    );
  });

  it.each([
    ['listed', { listing: 'listed' }],
    ['sent back with a note', { listing: 'changesRequested' }],
    ['suspended before its review', { listing: 'inReview', isWritable: false }],
  ] as const)('does not keep the welcome next to a distributor that is %s', (_case, patch) => {
    expect(justFoundedAs(patch)).not.toContain('ya está en Hornilla');
  });

  it('tells the office how many days of trial are left', () => {
    expect(textOf(inArea('office', <OfficeHomePage />, OWNER))).toMatch(
      /Prueba gratis · quedan? \d+ días?|Prueba terminada/,
    );
  });

  it('warns the office when the distributor is read-only', () => {
    const current = workingAs([memberOf('owner')], { status: 'suspended' });
    const suspended = accountOf({
      current: current.status === 'ready' ? { ...current, isWritable: false } : current,
    });
    const text = textOf(inArea('office', <OfficeHomePage />, suspended));

    expect(text).toContain('Suspendida');
    expect(text).toContain('solo lectura');
  });

  it('has an empty order list for the customer', () => {
    const html = inArea('customer', <CustomerOrdersPage />, accountOf(), ROUTES.customerOrders);

    expect(textOf(html)).toContain('Todavía no tienes pedidos.');
  });
});
