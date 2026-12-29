import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { NavItem } from './nav-items';

// The current destination: brand tint behind, brand colour on the icon, and the label in ink.
// A grey or very dark brand derives a `primary-text` dimmer than the other labels, so the label
// never takes it: the current destination must not look like the disabled one.
export const CURRENT_TINT = 'group-aria-[current=page]:bg-primary-soft';
export const CURRENT_ICON = 'group-aria-[current=page]:text-primary-text';
// ui-system §13: in the driver ambient ink leads, not the brand: an ink block, inverted glyph.
export const DRIVER_CURRENT_BLOCK =
  'in-data-[ambient=driver]:group-aria-[current=page]:bg-foreground';
export const DRIVER_CURRENT_GLYPH =
  'in-data-[ambient=driver]:group-aria-[current=page]:text-background';

/** The look of one destination of the bottom bar: a link, or the button that opens "Más". */
export const barItemClass = (isRoomy: boolean) =>
  cn(
    'group flex w-full flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-semibold',
    'text-muted-foreground transition-colors motion-fast',
    'aria-[current=page]:font-bold aria-[current=page]:text-foreground',
    isRoomy ? 'min-h-14 text-sm' : 'min-h-12',
  );

/** Icon and label of a destination of the bottom bar. */
export function BarItemFace({ item }: { item: Pick<NavItem, 'icon' | 'label'> }) {
  return (
    <>
      {/* The pill marks the current destination by shape: never by colour alone. */}
      <span
        className={cn(
          'grid h-7 w-14 place-items-center rounded-full transition-colors motion-fast',
          CURRENT_TINT,
          CURRENT_ICON,
          DRIVER_CURRENT_BLOCK,
          DRIVER_CURRENT_GLYPH,
        )}
      >
        <item.icon aria-hidden="true" className="size-6" strokeWidth={ICON_STROKE} />
      </span>
      {/* Five names share 360 px: with a larger system text each one grows up to what its cell
          holds (21 % of it, "Vehículos" fits) and no further, so two never run into each other. */}
      <span className="max-w-full truncate text-[length:min(1em,21cqi)]">{item.label}</span>
    </>
  );
}
