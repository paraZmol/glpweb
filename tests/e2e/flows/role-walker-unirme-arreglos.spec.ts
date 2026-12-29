// role-walker: walk of 2026-12-23 before merging fase-4/unirme-arreglos. The first three were
// findings of that walk, fixed the same day; the last one was already right. EVERYTHING IS
// INVENTED.
import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import { ownShop, staffOf } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';
import { publishWorkerVersion } from '../support/worker-version';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const { a: A, c: C } = SEED_DISTRIBUTORS;
const joinButton = (page: Page) => page.getByRole('button', { name: /^Unirme a / });

/** An open driver invitation, for any account; returns the fragment of its link. */
async function openInvite(
  distributor: (typeof SEED_DISTRIBUTORS)[keyof typeof SEED_DISTRIBUTORS] = A,
): Promise<string> {
  const code = uniqueAutoId('Walk');
  const now = new Date();
  await writeDocument(`distributors/${distributor.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: distributor.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    status: 'pending',
    createdBy: distributor.members[0].user.uid,
    createdAt: now,
    updatedAt: now,
  });
  return `d=${distributor.id}&c=${code}`;
}

// Found 2026-12-23: the code left the address bar when it was read, so the reload asked to open
// the link again.
test('"Actualizar" of the new version strip on /unirme keeps the invitation', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({ ...PHONE, serviceWorkers: 'allow' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await signInAs(page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.goto(`/unirme#${await openInvite()}`);
  await expect(joinButton(page)).toBeVisible();
  await publishWorkerVersion(page);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await reloaded;
  await expect(joinButton(page)).toBeVisible({ timeout: 8_000 });
  await context.close();
});

// Found 2026-12-23: the alert of the suspended distributor stayed on the next card.
test('a second invitation opened in the same tab starts without the refusal of the first', async ({
  actors,
}, testInfo) => {
  const { page } = await actors.open(PHONE);
  await signInAs(page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  await page.goto(`/unirme#${await openInvite(C)}`);
  await joinButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  const second = await openInvite(A);
  await page.evaluate((hash) => (window.location.hash = hash), second);
  await expect(page.getByRole('button', { name: `Unirme a ${A.name}` })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 3_000 });
});

// PLAN 4.9: found 2026-12-23 (the open editor wrote it again with a consent nobody confirmed).
test('saving a card that was deleted elsewhere does not bring it back and says why', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const number = '900000081';
  const path = `distributors/${shop.id}/customers/${number}`;
  const at = new Date(Date.now() - 120_000);
  const by = shop.founder.uid;
  await writeDocument(path, {
    phone: number,
    name: 'Z. Ficha Paseo',
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: null,
    pointBy: null,
    pointAt: null,
    updatedBy: by,
    updatedAt: at,
    consentBy: by,
    consentAt: at,
    lastOrderAt: at,
  });
  const toBook = async (page: Page) => {
    await stubMapServices(page);
    await page.goto('/central/pedidos');
    await page.getByRole('button', { name: 'Libreta' }).click();
    return page;
  };
  // The first person on a phone (390 px): the editor takes the place of the list there.
  const onPhone = await actors.open(PHONE);
  await signInAs(onPhone.page, shop.person('central'), '/central');
  const first = await toBook(onPhone.page);
  const other = await toBook((await staffOf(actors, shop, 'central2', '/central')).page);
  await first.getByRole('button', { name: /^Editar la ficha/ }).click();
  await first.getByLabel('Nombre').fill('Z. Cambiada');
  await other.getByRole('button', { name: /^Borrar la ficha/ }).click();
  await other.getByRole('button', { name: 'Borrar de la libreta' }).click();
  await expect.poll(() => readDocument(path)).toBeNull();

  await first.getByRole('button', { name: 'Guardar ficha' }).click();

  await expect(
    first.getByText('Esta ficha ya no está en la libreta: alguien la borró.', { exact: false }),
  ).toBeVisible();
  await expect(first.getByRole('button', { name: 'Guardar ficha' })).toHaveCount(0);
  // On a phone the list comes back in place of the editor: the keyboard goes to its search.
  await expect(first.getByLabel('Buscar por celular')).toBeFocused();
  expect(await readDocument(path)).toBeNull();
});

test('pressing "Unirme" after the account changed in another tab joins the account on screen', async ({
  actors,
}, testInfo) => {
  const { page, context } = await actors.open(PHONE);
  const first = await createTestAccount(uniqueTag(testInfo));
  const second = await createTestAccount(uniqueTag(testInfo));
  await signInAs(page, first, '/inicio');
  await page.goto(`/unirme#${await openInvite()}`);
  await expect(joinButton(page)).toBeVisible();
  // The sign-in screen downloads after the clean-up, as on a busy phone: the guard takes the
  // invitation down and the page reloads before the address shows the code again (rg, 2026-12-28:
  // 3 of 8 runs of the whole suite lost it).
  const reloads = page.waitForRequest(
    (r) => r.isNavigationRequest() && r.frame() === page.mainFrame(),
  );
  await page.route('**/assets/**/*.js', async (route) => {
    await reloads;
    await route.continue().catch(() => {}); // The reload may have cancelled it.
  });
  const tab = await context.newPage();
  await tab.goto('/cuenta');
  const restarted = tab.waitForEvent('load');
  await tab.getByRole('button', { name: 'Cerrar sesión' }).first().click();
  await restarted;
  // A person takes seconds to sign in again: the invitation tab has been sent to the sign-in
  // by then (rg ×10, 2026-12-26: 250 ms later it was still starting and lost the link).
  await expect(page).toHaveURL(/\/ingresar/);
  await signInAs(tab, second, '/inicio');
  await expect(page.getByText(second.email)).toBeVisible();
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  expect(await readDocument(`distributors/${A.id}/members/${first.uid}`)).toBeNull();
  expect(await readDocument(`distributors/${A.id}/members/${second.uid}`)).not.toBeNull();
});
