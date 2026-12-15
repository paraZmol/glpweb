// A customer of Norte who orders from the form, for the flows where somebody else acts on the
// order (office, drivers). EVERYTHING HERE IS INVENTED.
import { expect, type Page, type TestInfo } from '@playwright/test';
import type { SeedUser } from '../../seed/data';
import { createTestAccount, uniqueTag } from './emulator-admin';
import { NORTE_PATH, saveAddress, stubMapServices } from './order-fixtures';
import { signInAs } from './sign-in';

export const ORDER_BUTTON = 'Hacer pedido';
const NEW_ORDER_URL = /\/pedidos\/[^/?]+\?d=gas-demo-norte$/;

export const orderIdOf = (page: Page) => new URL(page.url()).pathname.split('/').pop() ?? '';

/** A new customer with an address near the plant, signed in on `page`. */
export async function signInNewCustomer(page: Page, testInfo: TestInfo): Promise<SeedUser> {
  await stubMapServices(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account);
  await signInAs(page, account, '/inicio');
  return account;
}

/** Fills the form with `cart` (`p00-refill-1`) and sends it; waits for the confirmation. */
export async function sendOrder(page: Page, cart = 'p00-refill-1'): Promise<string> {
  await page.goto(`${NORTE_PATH}/pedir?c=${cart}`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  const send = page.getByRole('button', { name: ORDER_BUTTON, exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page).toHaveURL(NEW_ORDER_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  return orderIdOf(page);
}
