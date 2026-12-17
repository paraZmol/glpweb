import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './router';
import { captureInstallPrompt } from './lib/pwa/install-prompt';
import { followSystemTheme } from './lib/theme';
import { warmIntlWhenIdle } from './lib/warm-intl';
import './index.css';

followSystemTheme();
// The browser offers to install as soon as the page qualifies: keep that offer for later (PLAN 7.1).
captureInstallPrompt();
warmIntlWhenIdle();

// Browser tests open their sessions through a test-only entry (PLAN 2.1). The switch is
// decided when the app is built: without it this branch, and the file it loads, are not in
// the bundle at all. `scripts/check-dist.mjs` checks that before every deploy.
if (import.meta.env.VITE_E2E_SIGN_IN === 'true') {
  void import('./features/auth/e2e-entry').then((entry) => entry.installE2eSignIn());
  void import('./features/auth/e2e-staff-entry').then((entry) => entry.installE2eStaff());
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
