// role-walker: the error screens walked by every role on 2026-12-23, at 390 and 1440 px.
import { expect } from '@playwright/test';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import { signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const SCREENS = [
  ['404', '/esta-direccion-no-existe'],
  ['403', '/central'],
] as const;

for (const [code, path] of SCREENS) {
  test(`the two ways of the ${code} are stacked on a phone, like the other error screens`, async ({
    actors,
  }) => {
    test.fail(
      true,
      '2026-12-23, BAJO: PLAN §11 says the buttons of the error screens stack at full width on a phone; 403 and 404 still sit side by side',
    );
    const { page } = await actors.open(PHONE);
    await signInAsSeedUser(page, 'customer');
    await page.goto(path);
    await expect(page.getByText(`Error ${code}`)).toBeVisible();
    const home = await page.getByRole('link', { name: 'Ir a mi inicio' }).boundingBox();
    const cover = await page.getByRole('link', { name: 'Ver la portada' }).boundingBox();
    expect(cover!.y).toBeGreaterThanOrEqual(home!.y + home!.height);
    expect(cover!.width).toBeCloseTo(home!.width, 0);
  });
}
