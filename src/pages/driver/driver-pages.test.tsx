import { describe, expect, it } from 'vitest';
import { accountOf, memberOf, workingAs } from '../../../tests/support/account-fixtures';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import { AppShell } from '../../components/layout/app-shell';
import { ROUTES } from '../../lib/routes';
import { DriverHomePage } from './home';
import { DriverShiftPage } from './shift';

const driver = accountOf({ current: workingAs([memberOf('driver')]) });

// PLAN 4.5, 5.1: the driver's two screens never draw a blank page while their data loads.
describe('the driver screens', () => {
  it.each([
    [DriverHomePage, ROUTES.driverHome, 'Tu reparto.', 'Cargando tu reparto'],
    [DriverShiftPage, ROUTES.driverShift, 'Tu jornada.', 'Cargando tu jornada'],
  ] as const)('open with their title and their skeleton', (Page, path, title, loading) => {
    const text = textOf(
      renderStatic(<Page />, { path, shell: <AppShell area="driver" />, account: driver }),
    );
    expect(text).toContain(title);
    expect(text).toContain(loading);
  });

  it('says the distributor is read-only on the shift screen', () => {
    const readOnly = accountOf({
      current: {
        ...workingAs([memberOf('driver')], { status: 'suspended' }),
        isWritable: false,
      } as ReturnType<typeof workingAs>,
    });
    const text = textOf(
      renderStatic(<DriverShiftPage />, {
        path: ROUTES.driverShift,
        shell: <AppShell area="driver" />,
        account: readOnly,
      }),
    );
    expect(text).toContain('Distribuidora suspendida.');
  });
});
