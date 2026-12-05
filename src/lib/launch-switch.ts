// The one switch for ordering from the app (PLAN 4.2, 4.6). Orders are not open to the public
// yet: this build-time value is OFF in every build and deployment and ON only for a build that
// talks to the local emulators (`npm run dev` or the E2E build) and asks for it explicitly with
// `VITE_ORDERS_OPEN=true`. A build for the real project is never both at once, so no deployment
// can turn it on by accident. Lifting the switch for everyone is a decision of the plan (§11).
// This only hides the screens: the rules refuse every app order until /platform/launch says
// `ordersOpen: true` (scripts/set-orders-open.mjs, PLAN §11 2026-12-05). Opening needs both.

interface LaunchEnv {
  DEV?: boolean;
  VITE_USE_EMULATORS?: string;
  VITE_ORDERS_OPEN?: string;
}

/** The rule on its own, so a test can try each combination. */
export function ordersOpenIn(env: LaunchEnv): boolean {
  const talksToEmulators = env.DEV === true || env.VITE_USE_EMULATORS === 'true';
  return talksToEmulators && env.VITE_ORDERS_OPEN === 'true';
}

/** Whether this build lets customers order. Read where it is used, never cached in a module. */
export function areOrdersOpen(): boolean {
  return ordersOpenIn(import.meta.env);
}
