import type { ComponentType } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { DistributorSkeleton } from './components/distributor/distributor-cover';
import { AreaLoading } from './components/layout/area-loading';
import { PublicShell } from './components/layout/public-shell';
import { RootLayout } from './components/layout/root-layout';
import { RouteError } from './components/layout/route-error';
import { ROUTES } from './lib/routes';
import { HomePage } from './pages/public/home';

// One chunk per area (PLAN 2.4): only the home travels with the first load, so the initial
// JavaScript stays under the 200 KB gzip budget. Firebase arrives with the first chunk that
// needs the session or the database (the search of the home loads it once there is a point).
const areas = {
  public: () => import('./pages/public'),
  order: () => import('./pages/order'),
  account: () => import('./pages/account'),
  customer: () => import('./pages/customer'),
  driver: () => import('./pages/driver'),
  office: () => import('./pages/office'),
  // The guard and frame of the office alone: no screen pays for the others' code.
  officeFrame: () => import('./pages/office/frame'),
  // Screens of the office opened now and then: they stay out of the chunk of every other one.
  officeTeam: () => import('./pages/office/team'),
  officeShifts: () => import('./pages/office/shifts'),
  // The settlement of one shift, opened from the list: apart, so the list paints with less code.
  officeShift: () => import('./pages/office/shift-detail'),
  officePromotions: () => import('./pages/office/promotions'),
  officeReports: () => import('./pages/office/reports-area'),
  platform: () => import('./pages/platform'),
};

type Areas = typeof areas;
type AreaModule<Area extends keyof Areas> = Awaited<ReturnType<Areas[Area]>>;

/**
 * A task of its own before an area is asked for. Asking for one adds a preload link per file it
 * needs; on the first load the router asks for three areas while the app starts, and all those
 * links in the same task as the start held a slow phone for close to half a second.
 */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Route `lazy` that takes one component out of the chunk of its area. */
function from<Area extends keyof Areas>(
  area: Area,
  pick: (module: AreaModule<Area>) => ComponentType,
) {
  return async () => {
    await nextTask();
    return { Component: pick((await areas[area]()) as AreaModule<Area>) };
  };
}

/** A guard, the frame of its area inside it, and the screens inside the frame. */
function guarded<Area extends keyof Areas>(
  area: Area,
  gate: (module: AreaModule<Area>) => ComponentType,
  shell: (module: AreaModule<Area>) => ComponentType,
  children: RouteObject[],
): RouteObject {
  return { lazy: from(area, gate), children: [{ lazy: from(area, shell), children }] };
}

const publicRoutes: RouteObject = {
  element: <PublicShell />,
  errorElement: <RouteError />,
  children: [
    { index: true, element: <HomePage /> },
    { path: ROUTES.signIn, lazy: from('public', (m) => m.SignInPage) },
    { path: ROUTES.register, lazy: from('public', (m) => m.RegisterPage) },
    { path: ROUTES.terms, lazy: from('public', (m) => m.TermsPage) },
    { path: ROUTES.privacy, lazy: from('public', (m) => m.PrivacyPage) },
    { path: ROUTES.cookies, lazy: from('public', (m) => m.CookiesPage) },
    { path: ROUTES.contact, lazy: from('public', (m) => m.ContactPage) },
    { path: ROUTES.forDistributors, lazy: from('public', (m) => m.ForDistributorsPage) },
    {
      path: ROUTES.distributor,
      lazy: from('public', (m) => m.DistributorPage),
      // The link people share: its cover paints while the page itself downloads.
      hydrateFallbackElement: <DistributorSkeleton />,
    },
    // Registered always; the page itself answers "not open yet" while ordering is closed.
    { path: ROUTES.order, lazy: from('order', (m) => m.OrderPage) },
    { path: '*', lazy: from('public', (m) => m.NotFoundPage) },
  ],
};

// Screens that fail on purpose so a browser test can see the error screens (PLAN 4.7). Like the
// test-only sign-in, they exist only in a build made with that switch; check-dist refuses them.
const forcedFailures: RouteObject[] =
  import.meta.env.VITE_E2E_SIGN_IN === 'true'
    ? [{ path: '/__e2e/fallo/:kind', lazy: async () => import('./pages/e2e-failures') }]
    : [];

const accountRoutes: RouteObject = {
  lazy: from('account', (m) => m.AccountLayout),
  errorElement: <RouteError />,
  children: [
    { path: ROUTES.appEntry, lazy: from('account', (m) => m.HomeGate) },
    guarded(
      'account',
      (m) => m.AcceptTermsGate,
      (m) => m.GateShell,
      [{ path: ROUTES.acceptTerms, lazy: from('account', (m) => m.AcceptTermsPage) }],
    ),
    guarded(
      'customer',
      (m) => m.CustomerGate,
      (m) => m.CustomerShell,
      [
        { path: ROUTES.customerHome, lazy: from('customer', (m) => m.CustomerHomePage) },
        { path: ROUTES.customerOrders, lazy: from('customer', (m) => m.CustomerOrdersPage) },
        { path: ROUTES.customerOrder, lazy: from('customer', (m) => m.OrderDetailPage) },
        { path: ROUTES.customerAddresses, lazy: from('customer', (m) => m.AddressesPage) },
        { path: ROUTES.account, lazy: from('customer', (m) => m.AccountPage) },
      ],
    ),
    // Any verified account may found a distributor (PLAN 2.2): the wizard has its own frame.
    guarded(
      'customer',
      (m) => m.CustomerGate,
      (m) => m.FocusShell,
      [{ path: ROUTES.newDistributor, lazy: from('customer', (m) => m.NewDistributorPage) }],
    ),
    // An invitation link (PLAN 3.2): any account with its terms accepted may open it. Its frame
    // offers to come back with another account instead of "Salir".
    guarded(
      'customer',
      (m) => m.CustomerGate,
      (m) => m.JoinShell,
      [{ path: ROUTES.join, lazy: from('customer', (m) => m.JoinPage) }],
    ),
    guarded(
      'driver',
      (m) => m.DriverGate,
      (m) => m.DriverShell,
      [
        { path: ROUTES.driverHome, lazy: from('driver', (m) => m.DriverHomePage) },
        { path: ROUTES.driverShift, lazy: from('driver', (m) => m.DriverShiftPage) },
        { path: ROUTES.driverCatalog, lazy: from('driver', (m) => m.DriverCatalogPage) },
        { path: ROUTES.driverPromotions, lazy: from('driver', (m) => m.DriverPromotionsPage) },
        { path: ROUTES.driverVehicles, lazy: from('driver', (m) => m.DriverVehiclesPage) },
      ],
    ),
    guarded(
      'officeFrame',
      (m) => m.OfficeGate,
      (m) => m.OfficeShell,
      [
        { path: ROUTES.officeHome, lazy: from('office', (m) => m.OfficeHomePage) },
        { path: ROUTES.officeOrders, lazy: from('office', (m) => m.OrdersPage) },
        { path: ROUTES.officeShifts, lazy: from('officeShifts', (m) => m.ShiftsPage) },
        { path: ROUTES.officeShift, lazy: from('officeShift', (m) => m.ShiftPage) },
        { path: ROUTES.officeProfile, lazy: from('officeTeam', (m) => m.EditProfilePage) },
        { path: ROUTES.officeCatalog, lazy: from('office', (m) => m.CatalogPage) },
        { path: ROUTES.officePromotions, lazy: from('officePromotions', (m) => m.PromotionsPage) },
        { path: ROUTES.officeStock, lazy: from('office', (m) => m.PlantStockPage) },
        { path: ROUTES.officeVehicles, lazy: from('office', (m) => m.VehiclesPage) },
        { path: ROUTES.officeStaff, lazy: from('officeTeam', (m) => m.StaffPage) },
        { path: ROUTES.officeReports, lazy: from('officeReports', (m) => m.ReportsPage) },
      ],
    ),
    guarded(
      'platform',
      (m) => m.PlatformGate,
      (m) => m.PlatformShell,
      [
        { path: ROUTES.platformHome, lazy: from('platform', (m) => m.PlatformHomePage) },
        { path: ROUTES.platformListing, lazy: from('platform', (m) => m.PlatformHomePage) },
      ],
    ),
  ],
};

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    // Only when the frame itself fails (the areas have their own boundary, inside the frame).
    errorElement: (
      <div className="flex min-h-dvh flex-col">
        <RouteError />
      </div>
    ),
    hydrateFallbackElement: (
      <div className="flex min-h-dvh flex-col">
        <AreaLoading />
      </div>
    ),
    children: [publicRoutes, accountRoutes, ...forcedFailures],
  },
]);
