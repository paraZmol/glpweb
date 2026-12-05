import type { ReactNode } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';

const LOGO_PX = 30;

/**
 * The bare frame of an error screen that has no frame of its own (the area failed to load, or
 * the account may not enter it): the logo, and the main landmark the skip link points at.
 */
export function ErrorFrame({ children }: { children: ReactNode }) {
  return (
    <div data-ambient="customer" className="flex flex-1 flex-col overflow-x-clip">
      <header className="mx-auto w-full max-w-7xl px-4 py-3 lg:px-8 lg:py-5">
        <HornillaLogo size={LOGO_PX} />
      </header>
      <main id="contenido" className="flex flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
