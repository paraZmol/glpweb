import { expect } from '@playwright/test';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import { signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

// User 2026-12-15: the central on a phone showed two navigation bars (the tabs of the section on
// top of the bottom bar). It keeps one; what the tabs held is under "Más".
test('the central on a phone has one bar and reaches every destination from it', async ({
  actors,
}) => {
  const owner = await actors.open(PHONE);
  const { page } = owner;
  await signInAsSeedUser(page, 'ownerA');
  await page.goto('/central/pedidos');
  await expect(page.getByRole('heading', { level: 1, name: 'Pedidos.' })).toBeVisible();

  expect(await page.getByRole('navigation').count()).toBe(1);
  const bar = page.getByRole('navigation', { name: 'Principal' });
  for (const name of ['Monitor', 'Pedidos', 'Jornadas', 'Cuenta']) {
    await expect(bar.getByRole('link', { name })).toBeVisible();
  }
  await expect(bar.getByRole('link', { name: 'Pedidos' })).toHaveAttribute('aria-current', 'page');

  await bar.getByRole('button', { name: 'Más' }).click();
  for (const name of ['Catálogo', 'Promociones', 'Stock', 'Vehículos', 'Personal']) {
    await expect(bar.getByRole('link', { name })).toBeVisible();
  }
  await bar.getByRole('link', { name: 'Vehículos' }).click();
  await expect(page).toHaveURL(/\/central\/vehiculos$/);
  // Standing on something under "Más" marks it, and no tabs of sections appear on top.
  await expect(bar.getByRole('button', { name: 'Más' })).toHaveAttribute('aria-current', 'page');
  expect(await page.getByRole('navigation').count()).toBe(1);

  await bar.getByRole('button', { name: 'Más' }).click();
  await page.keyboard.press('Escape');
  await expect(bar.getByRole('link', { name: 'Stock' })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'Más' })).toBeFocused();

  // A tap outside the panel only closes it: it does not reach the page behind.
  await bar.getByRole('button', { name: 'Más' }).click();
  await expect(bar.getByRole('link', { name: 'Stock' })).toBeVisible();
  await page.mouse.click(195, 200);
  await expect(bar.getByRole('link', { name: 'Stock' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/central\/vehiculos$/);
  expect(owner.errors).toEqual([]);
});
