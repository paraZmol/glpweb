import type { ManifestOptions } from 'vite-plugin-pwa';

/**
 * The web app manifest (PLAN 7.1). Read by `vite.config.ts`, so no `@/` imports here. The
 * colours are the light background of ui-system §5.1: a manifest holds one theme colour, and
 * `index.html` gives the browsers that read it the dark one by media query.
 */
export const pwaManifest: Partial<ManifestOptions> = {
  id: '/',
  name: 'Hornilla',
  short_name: 'Hornilla',
  description:
    'Pide gas a la distribuidora que prefieras y sigue tu pedido. Para distribuidoras: pedidos, reparto y caja.',
  lang: 'es-PE',
  dir: 'ltr',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  categories: ['shopping', 'business'],
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: '/icons/icon-maskable-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'maskable',
    },
    {
      src: '/icons/icon-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
  // Each role starts somewhere else: `/app` sends a signed-in account to its own area.
  shortcuts: [
    {
      name: 'Entrar a mi cuenta',
      short_name: 'Mi cuenta',
      url: '/app',
      icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    },
  ],
};
