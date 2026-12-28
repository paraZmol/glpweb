import { Link, NavLink, useLocation } from 'react-router';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { BarItemFace, barItemClass, CURRENT_ICON, DRIVER_CURRENT_GLYPH } from './bar-item';
import { MoreMenu } from './more-menu';
import type { NavItem } from './nav-items';

const NAV_LABEL = 'Principal';

/**
 * Whether the destination `to` lights up only on its own path: an area home with another
 * destination under it (`/central` and `/central/catalogo`) must not stay current there too.
 */
export function isExactDestination(to: string, items: readonly NavItem[]): boolean {
  return items.some((other) => other.to.startsWith(`${to}/`));
}

/** Whether `item` is where the person stands, also on a screen it covers (phone). */
export function isCurrentDestination(
  item: NavItem,
  pathname: string,
  items: readonly NavItem[],
): boolean {
  if (item.covers?.includes(pathname)) return true;
  if (pathname === item.to) return true;
  return !isExactDestination(item.to, items) && pathname.startsWith(`${item.to}/`);
}

/** Phone: fixed bar at the bottom, five destinations at most. Hidden from `lg:` up. */
export function BottomNav({ items, isRoomy }: { items: NavItem[]; isRoomy: boolean }) {
  const { pathname } = useLocation();
  return (
    <nav
      data-bottom-nav=""
      data-roomy={isRoomy ? '' : undefined}
      aria-label={NAV_LABEL}
      className="fixed inset-x-0 bottom-0 z-30 bg-card px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-raised lg:hidden"
    >
      <ul className="grid auto-cols-fr grid-flow-col">
        {items.map((item) => (
          <li key={item.to} className="@container">
            {item.more ? (
              <MoreMenu
                item={item}
                pathname={pathname}
                isCurrent={item.more.some((inner) =>
                  isCurrentDestination(inner, pathname, item.more ?? []),
                )}
              />
            ) : (
              <Link
                to={item.to}
                aria-current={isCurrentDestination(item, pathname, items) ? 'page' : undefined}
                className={barItemClass(isRoomy)}
              >
                <BarItemFace item={item} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Desktop: the same destinations as a vertical list inside the side bar. */
export function SideNav({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label={NAV_LABEL}>
      <ul className="flex flex-col gap-1">
        {items.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={isExactDestination(to, items)}
              className={cn(
                'group flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.9375rem] font-semibold',
                'text-muted-foreground transition-colors motion-fast hover:bg-muted hover:text-foreground',
                'aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold aria-[current=page]:text-foreground',
                'in-data-[ambient=driver]:aria-[current=page]:bg-foreground in-data-[ambient=driver]:aria-[current=page]:text-background',
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn('size-5', CURRENT_ICON, DRIVER_CURRENT_GLYPH)}
                strokeWidth={ICON_STROKE}
              />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
