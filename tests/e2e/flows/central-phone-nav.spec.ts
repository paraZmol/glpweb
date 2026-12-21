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
  // PLAN 8.1: the reports joined them (matrix §4, `/central/reportes`: owner and central).
  const destinations = ['Catálogo', 'Promociones', 'Stock', 'Vehículos', 'Reportes', 'Personal'];
  for (const name of destinations) {
    await expect(bar.getByRole('link', { name })).toBeVisible();
  }
  // Each destination says what it is for.
  await expect(bar.getByText('Productos y precios')).toBeVisible();
  await expect(bar.getByText('Quién trabaja contigo')).toBeVisible();
  await bar.getByRole('link', { name: /Vehículos/ }).click();
  await expect(page).toHaveURL(/\/central\/vehiculos$/);
  // The new page's heading takes the focus, and keeps it: not the heading of the page that
  // fades out, which unmounts and drops the focus to <body> (CI flake, 2026-12-17).
  await expect(page.getByRole('heading', { level: 1, name: 'Tus vehículos.' })).toBeFocused();
  // Standing on something under "Más" marks it, and no tabs of sections appear on top.
  const more = bar.getByRole('button', { name: 'Más, ahora en Vehículos' });
  await expect(more).toHaveAttribute('aria-current', 'page');
  expect(await page.getByRole('navigation').count()).toBe(1);
  // In the panel the current one is marked by more than colour.
  await more.click();
  await expect(bar.getByRole('link', { name: /Vehículos.*estás aquí/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Tabbing out of the panel closes it. The panel puts the focus on its first link in its first
  // frame: wait for it, or on a slow runner the first Tab starts from the button (CI, 2026-12-21).
  await expect(bar.getByRole('link', { name: /Catálogo/ })).toBeFocused();
  // One Tab per destination of the panel, and the last one leaves it.
  for (let i = 0; i < destinations.length; i++) await page.keyboard.press('Tab');
  await expect(bar.getByRole('link', { name: /Stock/ })).toHaveCount(0);

  await bar.getByRole('button', { name: /^Más/ }).click();
  await page.keyboard.press('Escape');
  await expect(bar.getByRole('link', { name: 'Stock' })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /^Más/ })).toBeFocused();

  // A tap outside the panel only closes it: it does not reach the page behind.
  await bar.getByRole('button', { name: /^Más/ }).click();
  await expect(bar.getByRole('link', { name: 'Stock' })).toBeVisible();
  await page.mouse.click(195, 200);
  await expect(bar.getByRole('link', { name: 'Stock' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/central\/vehiculos$/);
  expect(owner.errors).toEqual([]);
});
