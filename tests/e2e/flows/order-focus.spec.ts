import { expect } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { customerOf, ownShop } from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Review at the close of phase 4: the order form swaps from "loading your addresses" to ready,
// and a keyboard that stood on the folded conditions of the summary fell to the page.
test('the keyboard stays on the conditions of the summary when the form finishes loading', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const { page } = customer;
  const conditions = page.getByText('Condiciones del pedido y tus datos');

  // The reads of the profile and the addresses take a moment: the person acts in between.
  await page.route('**/google.firestore.v1.Firestore/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1`);
  await expect(conditions).toBeVisible();
  await conditions.focus();
  await expect(conditions).toBeFocused();

  await expect(page.getByRole('radio', { name: /Casa/ })).toBeVisible({ timeout: 30_000 });
  await expect(conditions).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Hornilla solo te conecta con la distribuidora')).toBeVisible();
  expect(customer.errors).toEqual([]);
});
