// role-walker
// Pass of 2026-12-30 over the install offer that tells what happened (PLAN §11 2026-12-30,
// docs/testing/matriz-de-roles.md, "Botón «Instalar» en lo público"). Closing the home card hands
// the focus on to the header; closing the card of `/cuenta` or of `/reparto` after it said how
// the dialog went drops the focus on the page body, so a keyboard or screen-reader user starts
// over from the top. Runs once (phone project), at 390 px.
import { expect, type Page, test } from '@playwright/test';
import { uniqueTag } from '../support/emulator-admin';
import { signInAsSeedUser } from '../support/sign-in';
import { createDriverWithoutShift, signInStaff } from '../support/staff-actions';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => !isMobile, 'A phone screen is enough: runs once');

/** Chromium's offer, whose dialog waits until `answerInstall` is called with the outcome. */
async function offerInstallAndWait(page: Page) {
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: new Promise((resolve) => {
        Object.assign(window, { answerInstall: resolve });
      }),
    });
    window.dispatchEvent(offer);
  });
}

async function answerInstall(page: Page, outcome: 'accepted' | 'dismissed') {
  await page.evaluate((value) => {
    (window as unknown as { answerInstall: (choice: object) => void }).answerInstall({
      outcome: value,
    });
  }, outcome);
}

const focusIsOnThePageBody = (page: Page) =>
  page.evaluate(() => document.activeElement === null || document.activeElement === document.body);

test.beforeEach(async ({ page }) => {
  await dismissStorageNotice(page);
});

test('closing the account card after "No se instaló" keeps the focus on the page', async ({
  page,
}) => {
  test.fail(
    true,
    'Found by role-walker 2026-12-30: "Ahora no" on the /cuenta card leaves the focus on <body>',
  );
  await signInAsSeedUser(page, 'customer');
  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await offerInstallAndWait(page);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Instalar' }).click();
  await expect(main.getByText('En la ventana que apareció, toca «Instalar».')).toBeVisible();
  await answerInstall(page, 'dismissed');
  await expect(main.getByText('No se instaló.')).toBeVisible();

  await main.getByRole('button', { name: 'Ahora no' }).focus();
  await page.keyboard.press('Enter');
  await expect(main.getByText('No se instaló.')).toHaveCount(0);
  expect(await focusIsOnThePageBody(page)).toBe(false);
});

test('closing the driver card after "Listo." keeps the focus on the page', async ({
  page,
}, testInfo) => {
  test.fail(
    true,
    'Found by role-walker 2026-12-30: "Entendido" on the /reparto card leaves the focus on <body>',
  );
  await signInStaff(page, await createDriverWithoutShift(uniqueTag(testInfo)));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await offerInstallAndWait(page);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Instalar' }).click();
  await expect(main.getByText('En la ventana que apareció, toca «Instalar».')).toBeVisible();
  await answerInstall(page, 'accepted');
  await expect(main.getByText('Listo.')).toBeVisible();

  await main.getByRole('button', { name: 'Entendido' }).focus();
  await page.keyboard.press('Enter');
  await expect(main.getByText('Listo.')).toHaveCount(0);
  expect(await focusIsOnThePageBody(page)).toBe(false);
});
