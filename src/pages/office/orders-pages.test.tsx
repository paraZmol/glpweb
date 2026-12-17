import { describe, expect, it } from 'vitest';
import { accountOf, memberOf, workingAs } from '../../../tests/support/account-fixtures';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import { AppShell } from '../../components/layout/app-shell';
import { ROUTES } from '../../lib/routes';
import { OrdersPage } from './orders';
import { ReportsPage } from './reports';
import { ShiftsPage } from './shifts';

const as = (role: 'owner' | 'dispatcher') => accountOf({ current: workingAs([memberOf(role)]) });

// PLAN 4.4, 4.5, 5.2, 8.1: the orders, the shifts and the reports of the central draw their place while they load.
describe('orders and shifts of the central', () => {
  it.each([
    ['owner', OrdersPage, ROUTES.officeOrders, 'Pedidos.', 'Cargando los pedidos'],
    ['dispatcher', OrdersPage, ROUTES.officeOrders, 'Pedidos.', 'Cargando los pedidos'],
    ['owner', ShiftsPage, ROUTES.officeShifts, 'Jornadas.', 'Cargando las jornadas'],
    ['dispatcher', ShiftsPage, ROUTES.officeShifts, 'Jornadas.', 'Cargando las jornadas'],
    ['owner', ReportsPage, ROUTES.officeReports, 'Reportes.', 'Cargando el reporte'],
    ['dispatcher', ReportsPage, ROUTES.officeReports, 'Reportes.', 'Cargando el reporte'],
  ] as const)(
    'the %s opens %s with its title and its skeleton',
    (role, Page, path, title, loading) => {
      const html = renderStatic(<Page />, {
        path,
        shell: <AppShell area="office" />,
        account: as(role),
      });

      expect(textOf(html)).toContain(title);
      expect(textOf(html)).toContain(loading);
    },
  );

  it('offers the phone order to a writable distributor', () => {
    const html = renderStatic(<OrdersPage />, {
      path: ROUTES.officeOrders,
      shell: <AppShell area="office" />,
      account: as('dispatcher'),
    });

    expect(textOf(html)).toContain('Pedido por teléfono');
  });

  it('offers the list of blocked accounts and says when the board was last seen', () => {
    const html = renderStatic(<OrdersPage />, {
      path: ROUTES.officeOrders,
      shell: <AppShell area="office" />,
      account: as('owner'),
    });

    expect(textOf(html)).toContain('Bloqueadas');
    expect(textOf(html)).toContain('Actualizar');
  });

  it('shows the refresh line on the shifts too', () => {
    const html = renderStatic(<ShiftsPage />, {
      path: ROUTES.officeShifts,
      shell: <AppShell area="office" />,
      account: as('dispatcher'),
    });

    expect(textOf(html)).toContain('Actualizar');
  });
});
