// role-walker: the connection drops right after joining, before the memberships are read again.
import { expect } from '@playwright/test';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { ownShop } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

test('offline right after joining offers to try again, not "this part is not for your account"', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const code = uniqueAutoId('Off');
  const now = new Date();
  await writeDocument(`distributors/${shop.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: shop.name,
    invitedByName: shop.founder.displayName,
    status: 'pending',
    createdBy: shop.founder.uid,
    createdAt: now,
    updatedAt: now,
  });
  const { page, context } = await actors.open(PHONE);
  const account = await createTestAccount(`${uniqueTag(testInfo)}-off`);
  await signInAs(page, account, '/inicio');
  await page.goto(`/unirme#d=${shop.id}&c=${code}`);
  const join = page.getByRole('button', { name: `Unirme a ${shop.name}` });
  await expect(join).toBeVisible();

  // The query for the account's own memberships does not reach the server before the cut.
  let cut = () => {};
  const offline = new Promise<void>((resolve) => (cut = resolve));
  await page.route(
    (url) => url.pathname.endsWith('/Listen/channel'),
    async (route) => {
      if ((route.request().postData() ?? '').includes('allDescendants')) {
        await offline;
        await route.abort().catch(() => {});
      } else await route.continue().catch(() => {});
    },
  );
  await join.click();
  await expect
    .poll(() => readDocument(`distributors/${shop.id}/members/${account.uid}`))
    .not.toBeNull();
  await context.setOffline(true);
  cut();

  const retry = page.getByRole('button', { name: 'Reintentar' });
  const refused = page.getByRole('heading', { name: 'Esta parte no es para tu cuenta.' });
  await expect(retry.or(refused)).toBeVisible({ timeout: 40_000 });
  await expect(refused).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await context.setOffline(false);
  await retry.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
});
