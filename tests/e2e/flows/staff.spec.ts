import { expect, type Locator, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { type Actor, DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { explainFailure, watchConsole } from '../support/screen-diagnosis';
import { type E2eIdentity, signInAs, signInHere } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Several people, each signing in, some accepting the terms first.
test.slow();

// PLAN 3.2: the staff of a distributor joins by invitation, and its owner manages it.

const STAFF_PATH = '/central/personal';
const A = SEED_DISTRIBUTORS.a;
const OWNERS_ONLY = 'Esta parte es solo para quien es titular de la distribuidora.';
const TERMS_BOX = /Acepto los Términos y condiciones/;
const PRIVACY_BOX = /Leí la Política de privacidad/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How late the files of a panel arrive on the slow network of one test. */
const SLOW_PANEL_MS = 3_000;
const NOT_FOR_THIS_ACCOUNT = 'Esta invitación no es para esta cuenta.';

const button = (page: Page | Locator, name: string | RegExp, exact = false) =>
  page.getByRole('button', { name, exact });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const linkTo = (code: string, distributorId: string = A.id) =>
  `/unirme#d=${distributorId}&c=${code}`;

async function openStaff(owner: Actor) {
  await owner.page.getByRole('link', { name: 'Personal', exact: true }).click();
  await expect(owner.page).toHaveURL(new RegExp(`${STAFF_PATH}$`));
  await expect(heading(owner.page)).toHaveText('Tu personal.');
}

/** The owner invites from the screen; returns the path of the link it would send. */
async function invite(owner: Actor, role: 'Titular' | 'Central' | 'Reparto', email = '') {
  const page = owner.page;
  await button(page, 'Invitar a alguien').click();
  await page.getByRole('radio', { name: new RegExp(`^${role}`) }).click();
  if (email) await page.getByLabel(/^Correo de Google/).fill(email);
  await button(page, 'Crear invitación').click();
  await expect(page.getByRole('heading', { name: 'Invitación lista.' })).toBeVisible();
  const link = new URL(await page.getByLabel('Enlace de la invitación').inputValue());
  await button(page, 'Listo').click();
  return `${link.pathname}${link.hash}`;
}

async function acceptTerms(page: Page) {
  await page.getByRole('checkbox', { name: TERMS_BOX }).check();
  await page.getByRole('checkbox', { name: PRIVACY_BOX }).check();
  await button(page, 'Aceptar y continuar').click();
}

test('the owner invites a driver by link; a new person signs in, accepts and joins; switched off, it loses access at once', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const owner = await actors.openSeed('ownerA');
  await owner.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openStaff(owner);

  // No address: any Google account with the link may use it, once, for 7 days.
  await button(owner.page, 'Invitar a alguien').click();
  await expect(
    owner.page.getByText(
      'Recomendado. Escribe el correo de Google que usa la persona: solo esa cuenta podrá unirse. Si no sabes su correo, déjalo vacío y envíale el enlace: lo podrá usar quien lo tenga. Escribe un correo solo si esa persona sabe que la invitas.',
    ),
  ).toBeVisible();
  await button(owner.page, 'Crear invitación').click();
  await expect(owner.page.getByRole('heading', { name: 'Invitación lista.' })).toBeVisible();
  const whatsapp = owner.page.getByRole('link', {
    name: 'Compartir por WhatsApp (abre WhatsApp en otra pestaña)',
    exact: true,
  });
  await expect(
    owner.page.getByText('Se abrirá WhatsApp: elige el chat de la persona y envía.'),
  ).toBeVisible();
  const message = new URL((await whatsapp.getAttribute('href')) ?? '').searchParams.get('text');
  await button(owner.page, 'Copiar enlace', true).click();
  await expect(
    owner.page.getByText('Enlace copiado. Pégalo en el chat de la persona.'),
  ).toBeVisible();
  const copied = await owner.page.evaluate(() => navigator.clipboard.readText());
  const link = new URL(copied);
  expect(link.pathname).toBe('/unirme');
  expect(link.search).toBe('');
  expect(link.hash).toMatch(new RegExp(`^#d=${A.id}&c=[A-Za-z0-9]{20}$`));
  expect(message).toContain(`${A.name} te invita a Hornilla como repartidor.`);
  expect(message).toContain(copied);
  await button(owner.page, 'Listo').click();
  // Among the others that wait, it says when it was made (ux-reviewer, 2026-11-21).
  await expect(
    owner.page.getByRole('article', { name: /^Invitación de Reparto, creada hoy, / }).first(),
  ).toContainText('Sin correo: la puede usar quien tenga el enlace');

  // Somebody Hornilla has never seen opens it on a phone, signed out. Its name is its own: the
  // staff of seeded A keeps whoever joined it in the earlier runs of this test.
  const name = `S. Invitada ${tag.slice(-8)}`;
  const newcomer: E2eIdentity = { email: `invitada-${tag}@example.com`, displayName: name };
  const driver = await actors.open(PHONE);
  await driver.page.goto(`${link.pathname}${link.hash}`);
  await expect(driver.page).toHaveURL(/\/ingresar\?desde=%2Funirme#d=/);
  await expect(
    driver.page.getByText(
      'Ingresa con la cuenta de Google con la que te invitaron: así vemos tu invitación.',
    ),
  ).toBeVisible();
  await signInHere(driver.page, newcomer);
  await expect(driver.page).toHaveURL(/\/aceptar-terminos$/);
  await acceptTerms(driver.page);
  await expect(heading(driver.page)).toHaveText(`${A.name} te invita como repartidor.`);
  // PLAN §11 (2026-10-16): once read, the code is out of the address bar.
  await expect(driver.page).toHaveURL(/\/unirme$/);
  // PLAN §11 (2026-10-15): who invites travels with the invitation.
  await expect(driver.page.getByText(SEED_USERS.ownerA.displayName, { exact: true })).toBeVisible();
  // The keyboard starts at the invitation, and "Saltar al contenido" does not lose it.
  await expect(heading(driver.page)).toBeFocused();
  await driver.page.getByRole('link', { name: 'Saltar al contenido' }).focus();
  await driver.page.keyboard.press('Enter');
  await expect(heading(driver.page)).toHaveText(`${A.name} te invita como repartidor.`);
  await expect(driver.page.getByText('¿No es tu cuenta?', { exact: false })).toBeVisible();
  await button(driver.page, `Unirme a ${A.name}`).click();
  await expect(driver.page).toHaveURL(/\/reparto$/);
  await expect(driver.page.getByText(`Te uniste a ${A.name} como Reparto.`)).toBeVisible();
  // Nothing of the invitation stays on the device.
  const stored = await driver.page.evaluate(() =>
    JSON.stringify({ ...localStorage, ...sessionStorage }),
  );
  expect(stored).not.toContain(link.hash.slice(-20));

  // The owner sees the person in the staff, and the invitation no longer waits.
  await owner.page.reload();
  const row = owner.page.getByRole('article').filter({ hasText: name });
  await expect(row).toContainText('Con acceso');
  expect((await readDocument(`distributors/${A.id}/invites/${link.hash.slice(-20)}`))?.status).toBe(
    'accepted',
  );

  // Switched off: the open session of the driver leaves its panel at once.
  await button(row, `Desactivar a ${name}`).click();
  await button(owner.page, 'Sí, desactivar').click();
  await expect(owner.page.getByText(`${name} ya no entra a ${A.name}.`)).toBeVisible();
  await expect(row).toContainText('Sin acceso');
  await expect(driver.page).toHaveURL(/\/inicio$/);
  // It is told why: its access was withdrawn (role walker, fourth pass).
  await expect(
    driver.page.getByText(`Ya no tienes acceso a ${A.name}`, { exact: false }),
  ).toBeVisible();
  expect([...owner.errors, ...driver.errors]).toEqual([]);
});

test('an invitation tied to an address refuses another account and lets that one in as central', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const invited = await createTestAccount(`${tag}-c`);
  const other = await createTestAccount(`${tag}-o`);
  const owner = await actors.openSeed('ownerA');
  await openStaff(owner);
  const path = await invite(owner, 'Central', invited.email.toUpperCase());
  await expect(
    owner.page.getByRole('article', { name: `Invitación de Central para ${invited.email}` }),
  ).toBeVisible();

  const wrong = await actors.open(DESKTOP);
  await signInAs(wrong.page, other, '/inicio');
  await wrong.page.goto(path);
  // PLAN §11 (2026-10-16): another account cannot even read it, nor tell it from a missing one.
  await expect(heading(wrong.page)).toHaveText(NOT_FOR_THIS_ACCOUNT);
  await expect(heading(wrong.page)).toBeFocused();
  await expect(
    wrong.page.getByText(
      `Estás con ${other.email}. Si te invitaron con otro correo, ingresa con esa cuenta.`,
      { exact: false },
    ),
  ).toBeVisible();
  await expect(button(wrong.page, 'Ingresar con otra cuenta de Google')).toBeVisible();
  await expect(wrong.page.getByRole('link', { name: 'Ir a mi inicio' })).toBeVisible();
  await expect(button(wrong.page, /^Unirme/)).toHaveCount(0);

  const right = await actors.open(DESKTOP);
  const rightConsole = watchConsole(right.page);
  await signInAs(right.page, invited, '/inicio');
  await right.page.goto(path);
  await expect(
    right.page.getByText('Esta invitación lleva tu correo porque', { exact: false }),
  ).toBeVisible();
  await button(right.page, `Unirme a ${A.name}`).click();
  // This step failed once, only on the CI: it says what was on screen if it ever does again.
  await expect(right.page)
    .toHaveURL(/\/central$/)
    .catch(explainFailure(right.page, rightConsole));
  await expect(right.page.getByText(`Te uniste a ${A.name} como Central.`)).toBeVisible();
  // Used, the invitation no longer keeps the address.
  const used = await readDocument(`distributors/${A.id}/invites/${path.slice(-20)}`);
  expect(used?.email).toBeNull();
  // The central does not manage the staff: no link, and the address sends it back.
  await expect(right.page.getByRole('link', { name: 'Personal' })).toHaveCount(0);
  await right.page.goto(STAFF_PATH);
  await expect(right.page).toHaveURL(new RegExp(`${STAFF_PATH}$`));
  await expect(right.page.getByRole('heading', { level: 1 })).toHaveText(
    'Esta parte no es para tu cuenta.',
  );
  await expect(right.page.getByText(OWNERS_ONLY)).toBeVisible();
  await expect(button(right.page, 'Crear invitación')).toHaveCount(0);
});

// Seen while looking into a CI failure: the new member was read back before the panel had
// downloaded, and the screen answered a successful join with "Ya formas parte".
test('while the panel is still downloading, joining never says the account was already in', async ({
  actors,
}, testInfo) => {
  const code = uniqueAutoId('Slow');
  const now = new Date();
  await writeDocument(`distributors/${A.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: A.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    status: 'pending',
    createdBy: SEED_USERS.ownerA.uid,
    createdAt: now,
    updatedAt: now,
  });
  const newcomer = await createTestAccount(`${uniqueTag(testInfo)}-s`);
  const actor = await actors.open(PHONE);
  await signInAs(actor.page, newcomer, '/inicio');
  await actor.page.goto(linkTo(code));
  await expect(button(actor.page, `Unirme a ${A.name}`)).toBeVisible();
  // A slow network: every file the panel still needs arrives some seconds after it is asked
  // for, long after the account has been read again.
  let arrival: Promise<void> | undefined;
  await actor.page.route('**/assets/*.js', async (route) => {
    arrival ??= new Promise((resolve) => setTimeout(resolve, SLOW_PANEL_MS));
    await arrival;
    await route.continue();
  });
  // Every headline the screen shows from now on, however briefly.
  await actor.page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seenHeadings: seen });
    new MutationObserver(() => {
      const text = document.querySelector('h1')?.textContent;
      if (text && !seen.includes(text)) seen.push(text);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  await button(actor.page, `Unirme a ${A.name}`).click();

  await expect(actor.page).toHaveURL(/\/reparto$/);
  const seen = await actor.page.evaluate(
    () => (window as unknown as { seenHeadings: string[] }).seenHeadings,
  );
  expect(seen).not.toContain(`Ya formas parte de ${A.name}.`);
});

test('expired, withdrawn, used and broken invitations say so; a member is told it already is one', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  // An open invitation of its own, as the owner leaves it (the seeded one is used only once
  // per seed, and this test runs again on every repetition): the first account uses it, the
  // second finds it used.
  const once = uniqueAutoId('Once');
  const now = new Date();
  await writeDocument(`distributors/${A.id}/invites/${once}`, {
    role: 'driver',
    email: null,
    distributorName: A.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    brandColor: A.brandColor,
    status: 'pending',
    createdBy: SEED_USERS.ownerA.uid,
    createdAt: now,
    updatedAt: now,
  });
  const first = await createTestAccount(`${tag}-1`);
  const second = await createTestAccount(`${tag}-2`);
  const firstActor = await actors.open(PHONE);
  await signInAs(firstActor.page, first, '/inicio');
  await firstActor.page.goto(linkTo(once));
  await button(firstActor.page, `Unirme a ${A.name}`).click();
  await expect(firstActor.page).toHaveURL(/\/reparto$/);

  const visitor = await actors.open(PHONE);
  await signInAs(visitor.page, second, '/inicio');
  await visitor.page.goto(linkTo(once));
  await expect(heading(visitor.page)).toHaveText('Esta invitación ya se usó.');

  // One past its seven days.
  const expired = uniqueAutoId('Old');
  const longAgo = new Date(Date.now() - 8 * DAY_MS);
  await writeDocument(`distributors/${A.id}/invites/${expired}`, {
    role: 'driver',
    email: null,
    distributorName: A.name,
    status: 'pending',
    createdBy: SEED_USERS.ownerA.uid,
    createdAt: longAgo,
    updatedAt: longAgo,
  });
  await visitor.page.goto(linkTo(expired));
  await expect(heading(visitor.page)).toHaveText('Esta invitación venció.');

  // Withdrawn by the owner: the link stops working at once.
  const owner = await actors.openSeed('ownerA');
  await openStaff(owner);
  const withdrawn = await invite(owner, 'Reparto', `anulada-${tag}@example.com`);
  const row = owner.page.getByRole('article', {
    name: `Invitación de Reparto para anulada-${tag}@example.com`,
  });
  await button(row, /^Anular/).click();
  await button(owner.page, 'Sí, anular').click();
  await expect(owner.page.getByText('Invitación anulada.')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await readDocument(`distributors/${A.id}/invites/${withdrawn.slice(-20)}`))?.status).toBe(
    'revoked',
  );
  // Tied to another address, it is not even readable to this account (PLAN §11, 2026-10-16).
  await visitor.page.goto(withdrawn);
  await expect(heading(visitor.page)).toHaveText(NOT_FOR_THIS_ACCOUNT);

  // A link cut short, and a code nobody created.
  await visitor.page.goto('/unirme#d=seed-dist-a&c=corto');
  await expect(heading(visitor.page)).toHaveText('Este enlace de invitación no está completo.');
  await visitor.page.goto(linkTo(uniqueAutoId('Nadie')));
  await expect(heading(visitor.page)).toHaveText(NOT_FOR_THIS_ACCOUNT);

  // Somebody of the staff opens a fresh one: it is a member already.
  const fresh = await invite(owner, 'Reparto');
  const member = await actors.openSeed('driverA');
  await member.page.goto(fresh);
  await expect(heading(member.page)).toHaveText(`Ya formas parte de ${A.name}.`);
  await button(member.page, 'Ir a mi panel').click();
  await expect(member.page).toHaveURL(/\/reparto$/);
});

test('the founder invites a co-owner by address; a co-owner cannot make anyone an owner', async ({
  actors,
}, testInfo) => {
  const coOwner = await createTestAccount(`${uniqueTag(testInfo)}-t`);
  const founder = await actors.openSeed('ownerA');
  await openStaff(founder);
  // An owner needs the address of its Google account.
  await button(founder.page, 'Invitar a alguien').click();
  await founder.page.getByRole('radio', { name: /^Titular/ }).click();
  await button(founder.page, 'Crear invitación').click();
  await expect(
    founder.page.getByText('Para invitar a un titular escribe su correo de Google.'),
  ).toBeVisible();
  await button(founder.page, 'Cancelar').click();
  const path = await invite(founder, 'Titular', coOwner.email);

  const actor = await actors.open(DESKTOP);
  await signInAs(actor.page, coOwner, '/inicio');
  await actor.page.goto(path);
  await expect(heading(actor.page)).toHaveText(`${A.name} te invita como titular.`);
  await button(actor.page, `Unirme a ${A.name}`).click();
  await expect(actor.page).toHaveURL(/\/central$/);
  await openStaff(actor);

  const page = actor.page;
  await button(page, 'Invitar a alguien').click();
  await expect(page.getByRole('radio', { name: /^Central/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Titular/ })).toHaveCount(0);
  await button(page, 'Cancelar').click();
  const founderRow = page.getByRole('article').filter({ hasText: SEED_USERS.ownerA.displayName });
  await expect(founderRow).toContainText('Registró la distribuidora');
  await expect(founderRow.getByRole('button')).toHaveCount(0);
  await expect(
    page
      .getByRole('article')
      .filter({ hasText: `${coOwner.displayName} (tú)` })
      .getByRole('button'),
  ).toHaveCount(0);
  const driverRow = page.getByRole('article').filter({ hasText: SEED_USERS.driverA.displayName });
  await button(driverRow, /^Cambiar rol/).click();
  await expect(driverRow.getByRole('radio', { name: 'Central' })).toBeVisible();
  await expect(driverRow.getByRole('radio', { name: 'Titular' })).toHaveCount(0);
  await button(driverRow, 'Cancelar').click();
  expect(actor.errors).toEqual([]);
});

test('the owner adds, renames, switches off and on its helpers', async ({ actors }, testInfo) => {
  const name = `T. Ayuda ${testInfo.repeatEachIndex}${uniqueTag(testInfo).slice(-4)}`;
  const owner = await actors.openSeed('ownerA');
  await openStaff(owner);
  const page = owner.page;
  await expect(page.getByRole('heading', { name: 'P. Ayudante' })).toBeVisible();

  await page.getByLabel('Nombre del ayudante').fill(`  ${name}  `);
  await button(page, 'Añadir').click();
  await expect(page.getByText(`Añadimos a ${name}.`)).toBeVisible();
  await button(page, `Renombrar a ${name}`).click();
  await page.getByLabel(`Nuevo nombre de ${name}`).fill(`${name} B`);
  await button(page, 'Guardar nombre').click();
  await expect(page.getByText('Guardamos el nombre.')).toBeVisible();
  const row = page.getByRole('article').filter({ hasText: `${name} B` });
  await button(row, /^Desactivar/).click();
  await expect(row).toContainText('No disponible');
  await button(row, /^Activar/).click();
  await expect(row).toContainText('Disponible');

  // A name with nothing visible is refused with its reason.
  await page.getByLabel('Nombre del ayudante').fill('​');
  await button(page, 'Añadir').click();
  await expect(
    page.getByText('Escribe el nombre con letras o números, sin caracteres invisibles.'),
  ).toBeVisible();
  expect(owner.errors).toEqual([]);
});

test('a read-only distributor shows its staff without a way to change it', async ({ actors }) => {
  const owner = await actors.openSeed('ownerC');
  await openStaff(owner);
  await expect(owner.page.getByText(/Hornilla suspendió tu distribuidora/)).toBeVisible();
  await expect(button(owner.page, 'Invitar a alguien')).toHaveCount(0);
  await expect(owner.page.getByLabel('Nombre del ayudante')).toHaveCount(0);
  await expect(owner.page.getByText('Todavía no tienes ayudantes.')).toBeVisible();
});
