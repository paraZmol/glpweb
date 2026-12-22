import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { pwaManifest } from './src/lib/pwa/manifest.ts';
import { e2eWorkerVersions } from './tests/e2e/support/worker-version.ts';

const DAY_SECONDS = 24 * 60 * 60;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable app and app shell offline (PLAN 7.1, 7.2; §11 2026-12-17).
    VitePWA({
      // A new version waits for the person to accept it: never a reload in the middle of a
      // delivery or of a half-written form (tracking-pwa §5).
      registerType: 'prompt',
      // Registered from a chunk loaded after the first paint (`components/pwa/pwa-manager`).
      injectRegister: false,
      manifest: pwaManifest,
      // The icons are in public/icons and listed in the manifest; the precache takes them below.
      includeManifestIcons: false,
      workbox: {
        // The code of every screen, the styles, the fonts and the icons: any screen opens
        // offline after the first visit, and a running version never misses a part of itself.
        // Photos stay out (megabytes) and are kept as they are seen, below.
        globPatterns: ['**/*.{js,css,html,woff2}', 'favicon.svg', 'google-g.svg', 'icons/*.png'],
        navigateFallback: '/index.html',
        // `/__/` is Firebase Hosting's own (sign-in helper, init.json): never the app.
        navigateFallbackDenylist: [/^\/__\//],
        // Takes the open tab on the first install, so the visit that installed it already
        // works offline. An update still waits for "Actualizar" (no skipWaiting).
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Only same-origin build files. Firestore, Auth, Realtime Database, the map tiles of
        // OpenStreetMap and its geocoder are never handled here: Firebase keeps its own copy and
        // the tile policy forbids a cache of our own (§11 2026-12-17).
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /^\/assets\/[^/]+\.(?:webp|jpg|jpeg|png|svg)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'hornilla-photos',
              expiration: { maxEntries: 40, maxAgeSeconds: 30 * DAY_SECONDS },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
    // `vite preview` of the E2E run only: a new worker version per browser context.
    e2eWorkerVersions(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // What the home already needs (the entry's static imports) travels in two files instead
        // of fifty: the same code compresses better and costs fewer requests on a slow phone.
        // Libraries apart, so most releases of ours do not make anybody download them again.
        // Lazy chunks are untouched: `$initial` never pulls in code behind an `import()`.
        codeSplitting: {
          groups: [
            { name: 'vendor', tags: ['$initial'], test: /node_modules/, priority: 2 },
            { name: 'shell', tags: ['$initial'], priority: 1 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // tests/scripts holds the tests of the local scripts that need no emulator.
    include: ['src/**/*.test.{ts,tsx}', 'tests/scripts/**/*.test.ts'],
    // Repository tests need the emulators: they run with vitest.emu.config.ts.
    exclude: ['**/*.emu.test.ts'],
  },
});
