import { describe, expect, it } from 'vitest';
import {
  accountOf,
  distributorOf,
  memberOf,
  SESSION,
  workingAs,
} from '../../../tests/support/account-fixtures';
import { count, renderStatic, tags, textOf } from '../../../tests/support/render-static';
import { AppShell } from '../../components/layout/app-shell';
import { DEFAULT_TIMEZONE } from '../../domain/tenancy/constants';
import type { ListingState } from '../../domain/tenancy/listing';
import type { Distributor } from '../../domain/tenancy/types';
import { formatLongDate } from '../../lib/format-date';
import { AREA_HOME, ROUTES } from '../../lib/routes';
import { EditProfilePage } from './edit-profile';
import { OfficeHomePage } from './home';
import { ListingStatus } from './listing-status';
import { OfficePlanNotice, trialEndPhrase } from './plan-notice';
import { YAPE_PLIN_HINT } from './profile-contact-fields';
import { BACK_TO_REVIEW } from './profile-edit-form';

const hrefs = (html: string) => tags(html, 'a').map((tag) => /href="([^"]+)"/.exec(tag)?.[1]);
const names = (html: string) => tags(html, 'input').map((tag) => /name="([^"]+)"/.exec(tag)?.[1]);

function status(
  listing: ListingState,
  patch: Partial<Distributor> = {},
  isFounder = true,
  isWritable = true,
): string {
  const distributor = distributorOf('d-norte', patch);
  return renderStatic(
    <ListingStatus
      distributor={distributor}
      listing={listing}
      isOwner
      isFounder={isFounder}
      isWritable={isWritable}
    />,
  );
}

function officeAs(role: 'owner' | 'dispatcher', listing: ListingState, patch = {}) {
  const working = workingAs([memberOf(role)], patch);
  return accountOf({ current: working.status === 'ready' ? { ...working, listing } : working });
}

function inOffice(page: React.ReactElement, account = officeAs('owner', 'listed'), path = '') {
  return renderStatic(page, {
    path: path || AREA_HOME.office,
    shell: <AppShell area="office" />,
    account,
  });
}

// PLAN 2.11: where the distributor stands with the review of the platform.
describe('listing status of the office', () => {
  it('tells a new distributor that it is in review and that customers do not see it yet', () => {
    const text = textOf(status('inReview', { listingApproved: false, acceptingOrders: false }));

    expect(text).toContain('En revisión');
    expect(text).toContain(
      'Estamos revisando tus datos. Mientras tanto puedes preparar tu catálogo; tus clientes todavía no te ven.',
    );
    expect(text).not.toContain('Copiar enlace');
  });

  it('shows the note of the platform and lets the founder correct the three data', () => {
    const html = status('changesRequested', {
      listingApproved: false,
      reviewNote: 'El RUC no coincide con la razón social.',
    });
    const text = textOf(html);

    expect(text).toContain('Cambios pedidos');
    expect(text).toContain('Nota de Hornilla');
    expect(text).toContain('El RUC no coincide con la razón social.');
    expect(text).toContain('Corregir mis datos');
    expect(hrefs(html)).toContain(ROUTES.officeProfile);
    // Closed until asked for: the private data is not read, nor shown, before that.
    expect(names(html)).toEqual([]);
  });

  it('tells a co-owner who corrects the data instead of offering a form that would fail', () => {
    const text = textOf(
      status('changesRequested', { listingApproved: false, reviewNote: 'Revisa el RUC.' }, false),
    );

    expect(text).not.toContain('Corregir mis datos');
    expect(text).toContain('los corrige quien registró la distribuidora');
  });

  // M3 (role-walker 2026-10-12): the rules refuse every write of a read-only distributor.
  it('does not offer a correction the rules would refuse while it is read-only', () => {
    const html = status(
      'changesRequested',
      { listingApproved: false, reviewNote: 'Revisa el RUC.', status: 'suspended' },
      true,
      false,
    );
    const text = textOf(html);

    expect(text).toContain('Revisa el RUC.');
    expect(text).not.toContain('Corregir mis datos');
    expect(text).toContain(
      'Mientras tu distribuidora esté en solo lectura no se pueden corregir estos datos.',
    );
    expect(hrefs(html)).not.toContain(ROUTES.officeProfile);
  });

  it('gives a listed distributor its public link, to open it and to copy it', () => {
    const html = status('listed');

    expect(textOf(html)).toContain('Visible en el buscador');
    expect(hrefs(html)).toContain('/d/gas-demo-norte');
    expect(textOf(html)).toContain('/d/gas-demo-norte');
    expect(textOf(html)).toContain('Copiar enlace');
  });

  it('says that an approved distributor that cannot operate is not shown', () => {
    const text = textOf(status('notOperating', { status: 'pastDue' }));

    expect(text).toContain('Sin operar');
    expect(text).toContain(
      'Hornilla ya revisó tus datos, pero tu distribuidora está en solo lectura: no aparece en el buscador ni en tu enlace hasta activar el plan.',
    );
    expect(text).not.toContain('Copiar enlace');
  });

  // A suspension is not fixed by paying: it says who decided it and where to ask.
  it('tells a suspended distributor that Hornilla suspended it and where to write', () => {
    const html = status('notOperating', { status: 'suspended' });
    const text = textOf(html);

    expect(text).toContain('Sin operar');
    expect(text).toContain(
      'Hornilla suspendió tu distribuidora: está en solo lectura y no aparece en el buscador ni en tu enlace. Para conocer el motivo o pedir que se revise, escribe a Contacto y reclamos',
    );
    expect(text).not.toContain('hasta activar el plan');
    expect(hrefs(html)).toContain(ROUTES.contact);
  });

  // PLAN 2.11: after correcting, the owner no longer reads "changes requested".
  it('says the corrections were sent, keeps the note and still lets the founder correct', () => {
    const html = status('correctionsSent', {
      listingApproved: false,
      reviewNote: 'El RUC no coincide con la razón social.',
      correctedAt: new Date('2026-10-11T20:30:00Z'),
    });
    const text = textOf(html);

    expect(text).toContain('Correcciones enviadas');
    expect(text).toContain('Recibimos tus correcciones y las estamos revisando de nuevo.');
    expect(text).not.toContain('Cambios pedidos');
    expect(text).toContain('El RUC no coincide con la razón social.');
    expect(text).toContain('Corregir mis datos');
    expect(text).toContain('Tus clientes todavía no te ven.');
  });

  it.each(['inReview', 'changesRequested', 'correctionsSent', 'listed', 'notOperating'] as const)(
    'never calls the distributor verified or authorised (%s)',
    (listing) => {
      expect(textOf(status(listing, { reviewNote: 'Nota.' }))).not.toMatch(
        /verificad[ao]|autorizad[ao]/i,
      );
    },
  );
});

describe('office home with the listing status (PLAN 2.11)', () => {
  it('puts the status above the set-up list, with one h1 on the page', () => {
    const html = inOffice(<OfficeHomePage />, officeAs('owner', 'inReview'));
    const text = textOf(html);

    expect(count(html, /<h1\b/)).toBe(1);
    expect(text.indexOf('Tu ficha en Hornilla')).toBeLessThan(
      text.indexOf('Completa tu distribuidora'),
    );
    expect(text).toContain('Ahora solo la ve tu personal');
    expect(hrefs(html)).toContain(ROUTES.officeProfile);
  });

  it('shows the status to the dispatcher too, without the ways to edit', () => {
    const html = inOffice(<OfficeHomePage />, officeAs('dispatcher', 'inReview'));

    expect(textOf(html)).toContain('En revisión');
    expect(hrefs(html)).not.toContain(ROUTES.officeProfile);
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS - 60_000);
const fullDay = (date: Date) => formatLongDate(date, DEFAULT_TIMEZONE);
/** Read-only in full, as docs/legal/terminos.md §10 says it (avisos-pedidos.md §10.3). */
const COSTS =
  'No recibe pedidos No aparece en el buscador ni en su enlace No se pueden cambiar sus datos';
const AFTER_TRIAL = `Cuando termine, tu distribuidora queda en solo lectura: ${COSTS}`;
const WHILE_READ_ONLY = `Puedes ver todo, pero: ${COSTS}`;
const ASK_HORNILLA = 'Para activar el plan, escribe a Hornilla. Escribir a Hornilla';
const ASK_OWNER = 'Para seguir operando, habla con la persona titular de tu distribuidora.';

/** The office of `role` with the plan of the distributor where a case needs it. */
function officeWithPlan(role: 'owner' | 'dispatcher', patch: Partial<Distributor>) {
  const working = workingAs([memberOf(role)], patch);
  const isWritable = patch.status === 'active' || (patch.trialEndsAt ?? new Date(0)) > new Date();
  return accountOf({
    current: working.status === 'ready' ? { ...working, isWritable } : working,
  });
}

// PLAN 9.3a: the office learns that the trial ends soon, ended, or that a payment is pending.
describe('notice of the plan in the office home', () => {
  const noticeOf = (role: 'owner' | 'dispatcher', patch: Partial<Distributor>) =>
    inOffice(<OfficeHomePage />, officeWithPlan(role, patch));

  it.each([
    [
      '7 days left',
      { status: 'trial', trialEndsAt: inDays(7) },
      `Tu prueba gratis termina el ${fullDay(inDays(7))}. ${AFTER_TRIAL}`,
    ],
    [
      '1 day left',
      { status: 'trial', trialEndsAt: inDays(1) },
      `Tu prueba gratis termina mañana. ${AFTER_TRIAL}`,
    ],
    [
      'a trial that is over',
      { status: 'trial', trialEndsAt: inDays(-2) },
      `Tu prueba gratis terminó y tu distribuidora está en solo lectura. ${WHILE_READ_ONLY}`,
    ],
    [
      'a pending payment',
      { status: 'pastDue' },
      `Hay un pago pendiente de tu plan y tu distribuidora está en solo lectura. ${WHILE_READ_ONLY}`,
    ],
  ] as const)('tells the owner about %s and to write to Hornilla', (_case, patch, said) => {
    const html = noticeOf('owner', patch);

    expect(textOf(html)).toContain(`${said} ${ASK_HORNILLA}`);
    expect(hrefs(html)).toContain(ROUTES.contact);
  });

  it.each([
    [
      '3 days left',
      { status: 'trial', trialEndsAt: inDays(3) },
      `La prueba gratis termina el ${fullDay(inDays(3))}. ${AFTER_TRIAL}`,
    ],
    [
      'a trial that is over',
      { status: 'trial', trialEndsAt: inDays(-2) },
      `La prueba gratis terminó y tu distribuidora está en solo lectura. ${WHILE_READ_ONLY}`,
    ],
    [
      'a pending payment, without naming it',
      { status: 'pastDue' },
      `Tu distribuidora está en solo lectura por su plan con Hornilla. ${WHILE_READ_ONLY}`,
    ],
  ] as const)('sends the dispatcher to its owner about %s', (_case, patch, said) => {
    const text = textOf(noticeOf('dispatcher', patch));

    expect(text).toContain(`${said} ${ASK_OWNER}`);
    // For an owner who is a person, a debt is an economic detail of theirs (avisos §10.3).
    expect(text).not.toMatch(/pago|pendiente/i);
    expect(text).not.toContain('escribe a Hornilla');
  });

  it('names the notice, says its first line in bold and nothing else, and leaves by a button', () => {
    const html = noticeOf('owner', { status: 'trial', trialEndsAt: inDays(3) });
    const notice = html.slice(html.indexOf('<section aria-label="Aviso de tu plan"'));

    expect(notice).not.toBe('');
    expect(count(notice.slice(0, notice.indexOf('</section>')), /font-bold/g)).toBe(2);
    expect(tags(notice, 'a').find((tag) => tag.includes(`href="${ROUTES.contact}"`))).toMatch(
      /rounded-full/,
    );
  });

  it.each([
    ['ends soon, as a warning', { status: 'trial', trialEndsAt: inDays(3) }, 'state-paused-text'],
    ['is over, as an alert', { status: 'trial', trialEndsAt: inDays(-2) }, 'state-danger-text'],
    ['waits for a payment, as an alert', { status: 'pastDue' }, 'state-danger-text'],
  ] as const)('tells a plan that %s, in the tone of its chip', (_case, patch, tone) => {
    const html = noticeOf('owner', patch);
    const notice = html.slice(html.indexOf('<section aria-label="Aviso de tu plan"'));

    expect(notice.slice(0, 400)).toContain(tone);
  });

  it.each([
    ['8 days of trial left', { status: 'trial', trialEndsAt: inDays(8) }],
    ['an active plan', { status: 'active' }],
    ['a suspension, which has its own notice', { status: 'suspended' }],
  ] as const)('says nothing about the plan with %s', (_case, patch) => {
    const html = noticeOf('owner', patch);

    expect(html).not.toContain('Aviso de tu plan');
    expect(textOf(html)).not.toMatch(
      /Cuando termine|prueba gratis terminó|pago pendiente de tu plan/,
    );
  });

  it.each([
    ['owner', { status: 'pastDue' }],
    ['owner', { status: 'trial', trialEndsAt: inDays(-1) }],
    ['staff', { status: 'trial', trialEndsAt: inDays(2) }],
  ] as const)('never names an amount, a price or a way to pay (%s)', (audience, patch) => {
    const html = renderStatic(
      <OfficePlanNotice distributor={distributorOf('d-norte', patch)} audience={audience} />,
    );

    expect(textOf(html)).toMatch(/prueba gratis|pago pendiente/);
    expect(textOf(html)).not.toMatch(/S\/|precio|tarjeta|Yape|Plin|transferencia|dep[oó]sito/i);
  });

  it('says the day once, in the notice: no chip counts the days above it', () => {
    const text = textOf(noticeOf('owner', { status: 'trial', trialEndsAt: inDays(3) }));

    expect(text).not.toContain('Prueba gratis ·');
    expect(text).toContain(`Tu prueba gratis termina el ${fullDay(inDays(3))}.`);
    expect(textOf(noticeOf('owner', { status: 'trial', trialEndsAt: inDays(8) }))).toContain(
      'Prueba gratis · quedan 8 días',
    );
  });

  it('names the pending payment in the plan chip of the owner only', () => {
    expect(textOf(noticeOf('owner', { status: 'pastDue' }))).toContain('Pago pendiente');
    expect(textOf(noticeOf('dispatcher', { status: 'pastDue' }))).toContain('Solo lectura');
  });

  it('says read-only once, through the notice of the plan', () => {
    const text = textOf(noticeOf('owner', { status: 'trial', trialEndsAt: inDays(-2) }));

    expect(text.split('está en solo lectura.')).toHaveLength(2);
    expect(text).not.toContain('hasta activar el plan.');
  });
});

// The last two days are said as the chip says them: by the calendar of the business.
describe('trialEndPhrase', () => {
  // 21 dic 2026, 10:00 a. m. in Lima (UTC−5).
  const NOW = new Date('2026-12-21T15:00:00Z');

  it.each([
    ['later today', '2026-12-22T04:00:00Z', 'termina hoy'],
    ['tomorrow, though within 24 hours', '2026-12-22T06:00:00Z', 'termina mañana'],
    ['in three days', '2026-12-25T04:00:00Z', 'termina el 24 de diciembre de 2026'],
  ])('says a trial that ends %s', (_case, endsAt, said) => {
    expect(trialEndPhrase(new Date(endsAt), NOW)).toBe(said);
  });
});

describe('edit the public profile (PLAN 2.11)', () => {
  const html = inOffice(<EditProfilePage />, officeAs('owner', 'listed'), ROUTES.officeProfile);
  const text = textOf(html);

  it('shows every editable field with what is stored, under one h1', () => {
    const named = (name: string) =>
      tags(html, 'input').find((tag) => tag.includes(`name="${name}"`)) ?? '';

    expect(count(html, /<h1\b/)).toBe(1);
    expect(text).toContain('Edita tu ficha.');
    expect(names(html).filter(Boolean)).toEqual([
      'name',
      'contactPhone',
      'whatsapp',
      'yapePlinPhone',
      'complaintsBookUrl',
      'addressLine',
      'opensAt',
      'closesAt',
      'brandColor',
    ]);
    expect(named('name')).toContain('value="Gas Demo Norte"');
    expect(named('contactPhone')).toContain('value="900000011"');
    expect(named('opensAt')).toContain('value="07:00"');
    expect(named('opensAt')).toContain('type="time"');
    // PLAN §11 (2026-10-15): optional, and said not to send the page back to review.
    expect(named('complaintsBookUrl')).toContain('type="url"');
    expect(text).toContain('Libro de Reclamaciones virtual (opcional)');
    expect(text).toContain('Radio de cobertura');
    expect(text).toContain('5 km');
    // PLAN 5.4, docs/legal/avisos-pedidos.md §9.1: optional, with its notice under it.
    expect(named('yapePlinPhone')).toContain('inputMode="numeric"');
    expect(text).toContain('Número de Yape o Plin (opcional)');
    expect(text).toContain(YAPE_PLIN_HINT);
  });

  it('offers the seven days as buttons, pressed for the days it attends', () => {
    const days = tags(html, 'button').filter((tag) => /aria-label="(Lunes|Domingo)"/.test(tag));

    expect(count(html, /aria-label="(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo)"/)).toBe(
      7,
    );
    expect(days.find((tag) => tag.includes('Lunes'))).toContain('aria-pressed="true"');
    expect(days.find((tag) => tag.includes('Domingo'))).toContain('aria-pressed="false"');
  });

  it('previews the brand in light and in dark', () => {
    expect(count(html, /<figure class="light"/)).toBeGreaterThan(0);
    expect(count(html, /<figure class="dark"/)).toBeGreaterThan(0);
  });

  it('says nothing about a review before the name or a phone is touched', () => {
    expect(text).not.toContain(BACK_TO_REVIEW);
    expect(text).toContain('Guardar cambios');
    expect(BACK_TO_REVIEW).toContain('dejará de verse en el buscador');
    expect(BACK_TO_REVIEW).toContain('hasta que Hornilla la apruebe');
  });

  it('is for the owner: the dispatcher is told so and gets no form', () => {
    const dispatcher = inOffice(
      <EditProfilePage />,
      officeAs('dispatcher', 'listed'),
      ROUTES.officeProfile,
    );

    expect(textOf(dispatcher)).toContain('La ficha la edita quien es titular.');
    expect(names(dispatcher)).toEqual([]);
  });

  it('warns that nothing can be saved while the distributor is read-only, by its cause', () => {
    const readOnlyAs = (planStatus: Distributor['status']) => {
      const working = workingAs([memberOf('owner')], { status: planStatus });
      const account = accountOf({
        current: working.status === 'ready' ? { ...working, isWritable: false } : working,
      });
      return inOffice(<EditProfilePage />, account, ROUTES.officeProfile);
    };

    expect(textOf(readOnlyAs('pastDue'))).toContain(
      'Tu distribuidora está en solo lectura: no se pueden guardar cambios hasta activar el plan.',
    );
    const suspended = readOnlyAs('suspended');
    expect(textOf(suspended)).toContain('Hornilla suspendió tu distribuidora');
    expect(textOf(suspended)).not.toContain('hasta activar el plan');
    expect(hrefs(suspended)).toContain(ROUTES.contact);
  });

  // M3 (role-walker 2026-10-12): the form said "solo lectura" and then let everything be typed
  // and "Guardar cambios" be pressed.
  it('shows a read-only listing as data: every group disabled and nothing to save with', () => {
    const working = workingAs([memberOf('owner')], { status: 'suspended' });
    const account = accountOf({
      current: working.status === 'ready' ? { ...working, isWritable: false } : working,
    });
    const readOnly = inOffice(<EditProfilePage />, account, ROUTES.officeProfile);
    const fieldsets = tags(readOnly, 'fieldset');

    expect(textOf(readOnly)).toContain('Tu ficha.');
    expect(textOf(readOnly)).not.toContain('Edita tu ficha.');
    expect(textOf(readOnly)).not.toContain('Guardar cambios');
    expect(count(readOnly, /type="submit"/)).toBe(0);
    expect(fieldsets).toHaveLength(3);
    expect(fieldsets.every((tag) => /\sdisabled(=""|\s|>)/.test(tag))).toBe(true);
    expect(readOnly).toContain('value="Gas Demo Norte"');
    // The writable form has none of that.
    expect(tags(html, 'fieldset').some((tag) => /\sdisabled(=""|\s|>)/.test(tag))).toBe(false);
  });

  it('calls the way into the profile "Ver ficha" while nothing in it can be changed', () => {
    const working = workingAs([memberOf('owner')], { status: 'pastDue' });
    const account = accountOf({
      current: working.status === 'ready' ? { ...working, isWritable: false } : working,
    });
    const said = textOf(inOffice(<OfficeHomePage />, account));

    expect(said).toContain('Ver ficha');
    expect(said).not.toContain('Editar ficha');
  });

  it('says once that a suspended, approved distributor is held by Hornilla', () => {
    const working = workingAs([memberOf('owner')], { status: 'suspended' });
    const account = accountOf({
      current:
        working.status === 'ready'
          ? { ...working, isWritable: false, listing: 'notOperating' }
          : working,
    });
    const said = textOf(inOffice(<OfficeHomePage />, account));

    expect(said.split('Hornilla suspendió tu distribuidora')).toHaveLength(2);
    expect(said).not.toContain('hasta activar el plan');
  });

  it('belongs to the account that is signed in', () => {
    expect(distributorOf('d-norte').ownerUid).toBe(SESSION.uid);
  });
});
