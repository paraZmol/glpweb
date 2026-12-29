// role-walker: joining by invitation (`/unirme`), walked on 2026-12-23 after the screen began to
// keep a skeleton until the new panel arrives. Each test is something a person ran into, fixed the
// same day.
import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { explainFailure, watchConsole } from '../support/screen-diagnosis';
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

/** An open driver invitation of distributor A, for any account; returns its code. */
async function openInvite(): Promise<string> {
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
  return code;
}

/**
 * A new account, on a phone, looking at an open driver invitation of its own. With `clock`, the
 * page's timers can be moved forward (time still flows by itself).
 */
async function invited(actors: Actors, tag: string, { clock = false } = {}) {
  const code = await openInvite();
  const actor = await actors.open(PHONE);
  if (clock) await actor.page.clock.install();
  // Before the first navigation, as it asks: `untilListening` needs it.
  const reads = await countFirestoreReads(actor.page);
  const account = await createTestAccount(tag);
  await signInAs(actor.page, account, '/inicio');
  const path = `/unirme#d=${A.id}&c=${code}`;
  await actor.page.goto(path);
  await expect(joinButton(actor.page)).toBeVisible();
  return { ...actor, path, reads, uid: account.uid };
}

/**
 * Holds every script asked for from now on: the panel has not arrived yet. `letNewOnesThrough`
 * keeps what is held stuck for good but serves what is asked for afterwards (a page loaded anew).
 */
async function holdPanelFiles(page: Page) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  const stuck = new Promise<void>(() => {});
  let cut = false;
  let isHolding = true;
  await page.route('**/assets/*.js', async (route) => {
    if (!isHolding) return route.continue();
    await Promise.race([gate, stuck]);
    await (cut ? route.abort() : route.continue()).catch(() => {});
  });
  return {
    cut: () => {
      cut = true;
      open();
    },
    release: open,
    letNewOnesThrough: () => {
      isHolding = false;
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
  const { page, context, path, reads, uid } = await invited(actors, uniqueTag(testInfo));
  const second = await context.newPage();
  const consoleLines = watchConsole(second);
  await second.goto(path);
  await expect(joinButton(second)).toBeVisible();
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  // The first tab has finished entering, as when a person moves on to the other one: it shows
  // its panel and follows its own member live. The second tab reads through the first one (one
  // cache and one stream for both) and reads once: pressed while the first was still setting up
  // its listeners, the emulator now and then left it without the membership, on a 403 (about 1
  // in 1800 runs).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await untilListening(reads, `distributors/${A.id}/members/${uid}`);
  await joinButton(second).click();
  await expect(second.getByRole('heading', { level: 1 })).toHaveText(
    `Ya formas parte de ${A.name}.`,
  );
  await second.getByRole('button', { name: 'Ir a mi panel' }).click();
  await expect(second).toHaveURL(/\/reparto$/);
  await expect(second.getByRole('heading', { level: 1 }))
    .toHaveText('Sin jornada aprobada.')
    .catch(explainFailure(second, consoleLines));
});

/**
 * Holds the query of the page for the account's own memberships (a collection-group query, the
 * only one the app sends) on its way to the server, until `release()`. The rest of what the page
 * sends waits behind it: that channel sends one request at a time.
 */
async function holdMembershipsQuery(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname.endsWith('/Listen/channel'),
    async (route) => {
      if ((route.request().postData() ?? '').includes('allDescendants')) await gate;
      await route.continue().catch(() => {});
    },
  );
  return { release };
}

// PLAN §11, 2026-12-28: the tabs share one cache, and the second one answered its read of the
// memberships from it, as confirmed by the server, while the first one still waited for the
// server's answer to the same query: without the membership, and for good ("Esta parte no es
// para tu cuenta." until reloading). Held here, it happens every time instead of 3 in 5 runs.
test('a second tab enters its panel while the first one still reads the memberships', async ({
  actors,
}, testInfo) => {
  const { page, context, path } = await invited(actors, uniqueTag(testInfo));
  const second = await context.newPage();
  await second.goto(path);
  await expect(joinButton(second)).toBeVisible();
  const firstTabQuery = await holdMembershipsQuery(page);
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await joinButton(second).click();
  const alreadyIn = second.getByRole('heading', { name: `Ya formas parte de ${A.name}.` });
  await expect(alreadyIn).toBeVisible();
  await second.getByRole('button', { name: 'Ir a mi panel' }).click();
  await expect(alreadyIn).toHaveCount(0);
  // The second tab has decided what the account is, with the first tab's query still held.
  await expect(second.getByRole('status').filter({ hasText: 'Cargando tu cuenta' })).toHaveCount(0);
  firstTabQuery.release();
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
});

test('the keyboard focus is not dropped while entering the panel, even a slow one', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo), { clock: true });
  const panel = await holdPanelFiles(page);
  await joinButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(skeleton(page)).toBeFocused();
  // Seven seconds on a weak signal: the wait for the panel's heading has not given up.
  await page.clock.fastForward(7_000);
  panel.release();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('reloading the invitation does not say the link is missing a part', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Abre otra vez el enlace de tu invitación.',
  );
  await expect(
    page.getByText('Si recargaste la página, abre de nuevo el mismo enlace.'),
  ).toBeVisible();
  await expect(page.getByText('Le falta una parte', { exact: false })).toHaveCount(0);
});

test('the "no connection" refusal of an attempt goes away when the connection returns', async ({
  actors,
}, testInfo) => {
  const { page, context } = await invited(actors, uniqueTag(testInfo));
  await joinButton(page).click();
  await context.setOffline(true);
  const refusal = page.getByRole('alert').filter({ hasText: 'No hay conexión.' });
  await expect(refusal).toBeVisible();
  await context.setOffline(false);
  await expect(joinButton(page)).toBeEnabled();
  await expect(refusal).toHaveCount(0);
});

test('panel files that fail to arrive are not announced as a new version', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo));
  await page.route('**/assets/*.js', (route) => route.abort());
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await expect(skeleton(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'No pudimos abrir esta pantalla.',
  );
  await expect(page.getByText('puede ser la señal o una versión nueva')).toBeVisible();
});

test('a panel that takes long to arrive: it says the joining is done and "Reintentar" gets in', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo), { clock: true });
  const panel = await holdPanelFiles(page);
  await joinButton(page).click();
  await expect(skeleton(page)).toBeAttached();
  await page.clock.fastForward(10_000);
  await expect(page.getByText('Ya te uniste. Está tardando por la señal.')).toBeVisible();
  panel.letNewOnesThrough();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
});

test('a reload while entering the panel leaves a way to it', async ({ actors }, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo));
  const panel = await holdPanelFiles(page);
  await joinButton(page).click();
  await expect(skeleton(page)).toBeAttached();
  panel.letNewOnesThrough();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Abre otra vez el enlace de tu invitación.',
  );
  await expect(page.getByText('Si ya te uniste, toca Ir a mi inicio.')).toBeVisible();
  await page.getByRole('link', { name: 'Ir a mi inicio' }).click();
  await expect(page).toHaveURL(/\/reparto$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
});

test('the signal drops with the focus on "Unirme": the focus stays and the press does nothing', async ({
  actors,
}, testInfo) => {
  const { page, context } = await invited(actors, uniqueTag(testInfo));
  await joinButton(page).focus();
  await context.setOffline(true);
  await expect(joinButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(joinButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sin conexión: para unirte necesitas internet.')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'No hay conexión.' })).toHaveCount(0);
  await context.setOffline(false);
  await expect(joinButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  await expect(joinButton(page)).toBeFocused();
});

test('a key pressed while the panel takes long does not drop the focus when it arrives', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo), { clock: true });
  const panel = await holdPanelFiles(page);
  await joinButton(page).click();
  await page.clock.fastForward(10_000);
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible();
  // Reaching "Reintentar" by keyboard stops the first wait for the panel's heading.
  await retry.focus();
  await page.keyboard.press('Shift');
  panel.release();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('"Reintentar" of a slow panel says on screen that it is retrying', async ({
  actors,
}, testInfo) => {
  const { page } = await invited(actors, uniqueTag(testInfo), { clock: true });
  const panel = await holdPanelFiles(page);
  await joinButton(page).click();
  await page.clock.fastForward(10_000);
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible();
  panel.letNewOnesThrough();
  // The new address takes the page away at once: what the button holds is noted where it
  // survives. All of it, so a spinner over a hidden "Reintentar" does not pass for the words.
  await retry.evaluate((button: HTMLElement) => {
    new MutationObserver(() => {
      if (button.getAttribute('aria-busy') === 'true' && button.checkVisibility())
        sessionStorage.setItem('e2e:retrying', button.textContent?.trim() ?? '');
    }).observe(button, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await retry.click();
  await expect(page).toHaveURL(/\/reparto$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  expect(await page.evaluate(() => sessionStorage.getItem('e2e:retrying'))).toBe('Reintentando…');
});

test('an invitation that cannot be read without a connection says it once, in focus', async ({
  actors,
}, testInfo) => {
  const { page, context } = await invited(actors, uniqueTag(testInfo));
  const another = await openInvite();
  await context.setOffline(true);
  await page.evaluate((hash) => (window.location.hash = hash), `#d=${A.id}&c=${another}`);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Sin conexión.');
  await expect(heading).toBeFocused();
  // The screen says it itself: the strip "Mostrando lo último que se guardó" steps aside.
  await expect(page.getByText('Mostrando lo último que se guardó')).toBeHidden();
});
