// Draws the app icons of the install (PLAN 7.1) from the Hornilla symbol, with no outside
// service: the headless Chromium of Playwright paints an SVG and saves the PNG.
//
//   node scripts/make-icons.mjs
//
// Writes into public/icons/. Run it again only if the logo changes (ui-system §9.1): the PNGs
// are committed, the build does not draw them.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const OUT = join(import.meta.dirname, '..', 'public', 'icons');

// The symbol on its 32-unit grid (ui-system §9.1, `public/favicon.svg`), light theme colours.
const SYMBOL = `
  <defs>
    <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffb224"/>
      <stop offset=".42" stop-color="#ff9a1f"/>
      <stop offset=".62" stop-color="#5cc8ff"/>
      <stop offset="1" stop-color="#2a6bff"/>
    </linearGradient>
  </defs>
  <circle cx="16" cy="16" r="12.4" fill="none" stroke="#1565e8" stroke-width="3.4"
    stroke-dasharray="2.1 3.465" transform="rotate(-8 16 16)"/>
  <path d="M16 7.6c2.9 3.3 4.9 5.6 4.9 8.5a4.9 4.9 0 0 1-9.8 0c0-2.9 2-5.2 4.9-8.5z" fill="url(#flame)"/>`;

/** Outer edge of the crown on the grid: radius plus half the stroke. */
const SYMBOL_RADIUS = 12.4 + 3.4 / 2;
const BACKGROUND = '#ffffff';

/**
 * `share` is the part of the side the symbol spans. A maskable icon keeps it inside the safe
 * circle (80 % of the side, W3C "maskable"): 0.62 leaves a margin for round and squircle masks.
 */
const ICONS = [
  { file: 'icon-192.png', size: 192, share: 0.8 },
  { file: 'icon-512.png', size: 512, share: 0.8 },
  { file: 'icon-maskable-512.png', size: 512, share: 0.62 },
  { file: 'icon-maskable-192.png', size: 192, share: 0.62 },
  // iOS rounds the corners itself and does not accept transparency.
  { file: 'apple-touch-icon-180.png', size: 180, share: 0.72 },
];

function svgOf({ size, share }) {
  const scale = (size * share) / (2 * SYMBOL_RADIUS);
  const offset = size / 2 - 16 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="${BACKGROUND}"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})">${SYMBOL}</g>
  </svg>`;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const icon of ICONS) {
    await page.setViewportSize({ width: icon.size, height: icon.size });
    await page.setContent(`<body style="margin:0">${svgOf(icon)}</body>`);
    await page.locator('svg').screenshot({ path: join(OUT, icon.file), omitBackground: false });
  }
} finally {
  await browser.close();
}
