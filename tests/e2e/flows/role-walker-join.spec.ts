// role-walker: joining by invitation (`/unirme`), walked on 2026-12-23 after the screen began to
// keep a skeleton until the new panel arrives. Each `test.fail` is something a person ran into.
import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const A = SEED_DISTRIBUTORS.a;

const joinButton = (page: Page) => page.getByRole('button', { name: `Unirme a ${A.name}` });
const skeleton = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Entrando a tu panel' });

/** A new account, on a phone, looking at an open driver invitation of its own. */
async function invited(actors: Actors, tag: string) {
  const code = uniqueAutoId('Join');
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
  const actor = await actors.open(PHONE);
  await signInAs(actor.page, await createTestAccount(tag), '/inicio');
  const path = `/unirme#d=${A.id}&c=${code}`;
  await actor.page.goto(path);
  await expect(joinButton(actor.page)).toBeVisible();
  return { ...actor, path };
}

/** Holds every script asked for from now on: the panel has not arrived yet. */
async function holdPanelFiles(page: Page) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let cut = false;
  await page.route('**/assets/*.js', async (route) => {
    await gate;
    await (cut ? route.abort() : route.continue()).catch(() => {});
  });
  return {
    cut: () => {
      cut = true;
      open();
    },
  };
}

test('the connection drops while entering the panel: it says so and "Reintentar" gets in', async ({
  actors,
}, testInfo) => {
  const { page, context } = await invited(actors, uniqueTag(testInfo));
  const panel = await holdPanelFiles(page);
  await joinButton(page).click();
  await expect(skeleton(page)).toBeAttached();
  await context.setOffline(true);
  panel.cut();
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible();
  await page.unroute('**/assets/*.js');
  await context.setOffline(false);
  await retry.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
});

test('a second tab that presses "Unirme" after joining offers the panel it speaks of', async ({
  actors,
}, testInfo) => {
  test.fail(true, '2026-12-23: it says "Entra a su panel desde aquí" over "Ir a mi inicio"');
  const { page, context, path } = await invited(actors, uniqueTag(testInfo));
  const second = await context.newPage();
  await second.goto(path);
  await expect(joinButton(second)).toBeVisible();
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await joinButton(second).click();
  await expect(second.getByRole('heading', { level: 1 })).toHaveText(
    `Ya formas parte de ${A.name}.`,
  );
  await expect(second.getByRole('button', { name: 'Ir a mi panel' })).toBeVisible({
    timeout: 5_000,
  });
});

test('the keyboard focus is not dropped while entering the panel', async ({ actors }, testInfo) => {
  test.fail(true, '2026-12-23: the focused button leaves the screen and focus falls to <body>');
  const { page } = await invited(actors, uniqueTag(testInfo));
  await holdPanelFiles(page);
  await joinButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(skeleton(page)).toBeAttached();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
});

test('reloading the invitation does not say the link is missing a part', async ({
  actors,
}, testInfo) => {
  test.fail(true, '2026-12-23: the code left the address bar, and a reload blames the link');
  const { page } = await invited(actors, uniqueTag(testInfo));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Le falta una parte', { exact: false })).toHaveCount(0, {
    timeout: 5_000,
  });
});

test('the "no connection" refusal of an attempt goes away when the connection returns', async ({
  actors,
}, testInfo) => {
  test.fail(true, '2026-12-23: "No hay conexión" stays on screen over an enabled button');
  const { page, context } = await invited(actors, uniqueTag(testInfo));
  await joinButton(page).click();
  await context.setOffline(true);
  const refusal = page.getByRole('alert').filter({ hasText: 'No hay conexión.' });
  await expect(refusal).toBeVisible();
  await context.setOffline(false);
  await expect(joinButton(page)).toBeEnabled();
  await expect(refusal).toHaveCount(0, { timeout: 5_000 });
});

test('panel files that fail to arrive are not announced as a new version', async ({
  actors,
}, testInfo) => {
  test.fail(true, '2026-12-23: a failed download reads "Hay una versión nueva de Hornilla."');
  const { page } = await invited(actors, uniqueTag(testInfo));
  await page.route('**/assets/*.js', (route) => route.abort());
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await expect(skeleton(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(
    'Hay una versión nueva de Hornilla.',
    { timeout: 5_000 },
  );
});
