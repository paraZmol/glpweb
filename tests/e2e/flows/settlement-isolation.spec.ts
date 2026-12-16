import { expect } from '@playwright/test';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import { DENIED, directPatch, directRead, OK, openAs, tokenOf } from '../support/plant-walk';
import { button, dayShop, writeShift } from '../support/shift-day';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// testing-strategy §3 flow 5 for phase 5: the owner and the dispatcher of distributor B never
// read a shift, a settlement or a name of A, on screen, by direct link or by a modified client.

test("the owner and the dispatcher of B never see A's shifts or settlements: not on their boards, not by link, not by a direct read or write", async ({
  actors,
}, testInfo) => {
  const a = await dayShop(testInfo);
  const b = await dayShop(testInfo);
  const nameA = a.person('reparto').displayName;
  const nameB = b.person('reparto').displayName;
  // A has one shift settled by its owner and another waiting to be settled; B has one waiting.
  const settledA = await writeShift(a, 'reparto', 'closing', {}, 'one');
  const ownerA = await openAs(actors, a, 'titular', DESKTOP);
  await ownerA.page.goto(`/central/jornadas/${settledA}`);
  await ownerA.page.getByLabel('Llenos devueltos').fill('3');
  await ownerA.page.getByLabel('Vacíos recibidos').fill('0');
  await ownerA.page.getByLabel('Efectivo recibido').fill('0');
  await button(ownerA.page, 'Liquidar jornada').click();
  await button(ownerA.page, 'Sí, liquidar').click();
  await expect(ownerA.page.getByText(/^Liquidada el/)).toBeVisible();
  expect(await readDocument(`distributors/${a.id}/shiftSettlements/${settledA}`)).not.toBeNull();
  const waitingA = await writeShift(a, 'reparto', 'closing', {}, 'two');
  const waitingB = await writeShift(b, 'reparto', 'closing');
  // The same owner of A, on A: the control that shows what B must not see.
  await ownerA.page.goto('/central/jornadas');
  await expect(
    ownerA.page.getByRole('link', { name: `Liquidar la jornada de ${nameA}` }),
  ).toBeVisible();
  await expect(
    ownerA.page.getByRole('region', { name: /Liquidadas/ }).getByText(nameA),
  ).toBeVisible();

  for (const who of ['titular', 'central'] as const) {
    const person = await openAs(actors, b, who, DESKTOP);
    await person.page.goto('/central/jornadas');
    await expect(person.page.getByRole('heading', { name: /Por liquidar/ })).toBeVisible();
    await expect(person.page.getByText(nameB).first()).toBeVisible();
    await expect(person.page.getByText(nameA)).toHaveCount(0);
    await expect(
      person.page.getByText('Todavía no hay jornadas liquidadas.', { exact: false }),
    ).toBeVisible();

    // By link: the shift of A, closed or waiting, is not found; nothing of its settlement shows.
    for (const shiftId of [settledA, waitingA]) {
      await person.page.goto(`/central/jornadas/${shiftId}`);
      await expect(person.page.getByText('No encontramos esta jornada.')).toBeVisible();
      await expect(person.page.getByText(nameA)).toHaveCount(0);
      await expect(person.page.getByText(/^Liquidada el/)).toHaveCount(0);
      await expect(button(person.page, 'Liquidar jornada')).toHaveCount(0);
    }

    // By a modified client with this person's own token: A answers 403 to every read and write.
    const token = await tokenOf(person.page);
    for (const what of [
      `shifts/${settledA}`,
      `shifts/${waitingA}`,
      `shiftSettlements/${settledA}`,
      `driverShifts/${a.person('reparto').uid}`,
      `vehicleOdometers/v00`,
      `plantStock/p00`,
    ]) {
      expect(await directRead(token, a.id, what), what).toBe(DENIED);
    }
    for (const collection of ['shifts', 'shiftSettlements']) {
      expect(await directRead(token, a.id, collection, 5), collection).toBe(DENIED);
    }
    expect(
      await directPatch(token, `distributors/${a.id}/shifts/${waitingA}`, {
        status: { stringValue: 'closed' },
      }),
    ).toBe(DENIED);
    expect(
      await directPatch(token, `distributors/${a.id}/plantStock/p00`, {
        full: { integerValue: '999' },
      }),
    ).toBe(DENIED);
    // Control: the same token reads what is B's own.
    expect(await directRead(token, b.id, `shifts/${waitingB}`)).toBe(OK);
    expect(person.errors).toEqual([]);
  }

  // Nothing of A moved.
  expect(await readDocument(`distributors/${a.id}/shifts/${waitingA}`)).toMatchObject({
    status: 'closing',
  });
  expect(await readDocument(`distributors/${a.id}/plantStock/p00`)).toMatchObject({
    full: 43,
    empty: 10,
  });
  expect(await readDocument(`distributors/${b.id}/plantStock/p00`)).toMatchObject({
    full: 40,
    empty: 10,
  });
  expect(ownerA.errors).toEqual([]);
});
