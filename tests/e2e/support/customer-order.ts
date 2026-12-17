// A customer of Norte who orders from the form, for the flows where somebody else acts on the
// order (office, drivers). EVERYTHING HERE IS INVENTED.
import { expect, type Page, type TestInfo } from '@playwright/test';
import type { SeedUser } from '../../seed/data';
import { createTestAccount, readDocument, uniqueTag } from './emulator-admin';
import { NORTE, NORTE_PATH, saveAddress, stubMapServices } from './order-fixtures';
import { signInAs } from './sign-in';

export const ORDER_BUTTON = 'Hacer pedido';
const NEW_ORDER_URL = /\/pedidos\/[^/?]+\?d=gas-demo-norte$/;

export const orderIdOf = (page: Page) => new URL(page.url()).pathname.split('/').pop() ?? '';

/** The customer signed in on each page by `signInNewCustomer`. */
const customerOfPage = new WeakMap<Page, SeedUser>();

/** A new customer with an address near the plant, signed in on `page`. */
export async function signInNewCustomer(page: Page, testInfo: TestInfo): Promise<SeedUser> {
  await stubMapServices(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account);
  await signInAs(page, account, '/inicio');
  customerOfPage.set(page, account);
  return account;
}

/** Fills the form with `cart` (`p00-refill-1`) and sends it; waits for the confirmation. */
export async function sendOrder(page: Page, cart = 'p00-refill-1'): Promise<string> {
  await page.goto(`${NORTE_PATH}/pedir?c=${cart}`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  const send = page.getByRole('button', { name: ORDER_BUTTON, exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  try {
    await expect(page).toHaveURL(NEW_ORDER_URL);
  } catch (error) {
    throw new Error(`${String(error)}\n${await whyNoConfirmation(page)}`, { cause: error });
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  return orderIdOf(page);
}

/**
 * What the form shows and what the database holds when the confirmation does not come, for the
 * report of the failure (CI keeps no trace): whether the order is still being sent or was placed
 * without the page moving on, and any notice on screen.
 */
async function whyNoConfirmation(page: Page): Promise<string> {
  const notices = [
    ...(await page.getByRole('alert').allInnerTexts()),
    ...(await page.getByRole('status').allInnerTexts()),
  ].filter((text) => text.trim() !== '');
  const button = page.getByRole('button', { name: /Hacer pedido|Enviando tu pedido/ });
  const buttonText = (await button.allInnerTexts()).join(' | ') || 'no button';
  const customer = customerOfPage.get(page);
  const live = customer
    ? await readDocument(`distributors/${NORTE.id}/liveOrders/${customer.uid}`)
    : 'unknown customer';
  return [
    `Button: ${buttonText}`,
    `Notices: ${notices.length > 0 ? notices.join(' | ') : 'none'}`,
    `Live order in the database: ${JSON.stringify(live)}`,
  ].join('\n');
}
