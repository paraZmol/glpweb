import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { HeaderInstallButton } from '@/components/pwa/header-install-button';
import { ROUTES } from '@/lib/routes';
import { HeaderAccountPlaceholder } from './header-account-placeholder';
import { PublicMenu } from './public-menu';
import { isCurrentLink, PUBLIC_NAV } from './public-nav';

const HeaderAccount = lazy(() => import('./header-account'));

const LOGO_PX = 30;

/** Whether the page has scrolled under the sticky header, to give it its background. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return scrolled;
}

function DesktopNav() {
  const { pathname, hash } = useLocation();
  return (
    <nav aria-label="Menú principal" className="hidden lg:block">
      <ul className="flex items-center gap-1">
        {PUBLIC_NAV.map((link) => (
          <li key={link.to}>
            <Link
              to={link.to}
              aria-current={isCurrentLink(link.to, pathname, hash) ? 'page' : undefined}
              className="relative inline-flex min-h-11 items-center rounded-full px-3 text-[0.9375rem] font-semibold after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-current after:transition-transform after:motion-base hover:after:scale-x-100 focus-visible:after:scale-x-100 aria-[current=page]:text-primary-text aria-[current=page]:after:scale-x-100 xl:px-4 xl:after:inset-x-4"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Sticky header of the public pages (PLAN §11, 2026-10-16): logo, the menu (a bar on desktop, a
 * button with a panel on the phone), "Instalar" while the browser offers it (§11, 2026-12-30) and
 * "Ingresar". It takes a background once the page scrolls.
 */
export function PublicHeader() {
  const scrolled = useScrolled();
  return (
    <header
      data-scrolled={scrolled || undefined}
      className="sticky top-0 z-40 transition-[background-color,box-shadow] motion-instant data-scrolled:bg-background/95 data-scrolled:shadow-card data-scrolled:backdrop-blur"
    >
      <div className="relative mx-auto flex h-17 w-full max-lg:bg-background max-w-7xl items-center justify-between gap-4 px-4 lg:h-20 lg:px-8">
        <Link to={ROUTES.home} className="shrink-0 rounded-md" aria-label="Hornilla, inicio">
          <HornillaLogo size={LOGO_PX} />
        </Link>
        <DesktopNav />
        <div className="flex items-center justify-end gap-1 max-lg:flex-1 sm:gap-2">
          {/* Below lg the button measures the room the row leaves it: label, icon or nothing. */}
          <div className="flex justify-end max-lg:@container max-lg:min-w-0 max-lg:flex-1">
            <HeaderInstallButton />
          </div>
          <Suspense fallback={<HeaderAccountPlaceholder />}>
            <HeaderAccount />
          </Suspense>
          <PublicMenu />
        </div>
      </div>
    </header>
  );
}
