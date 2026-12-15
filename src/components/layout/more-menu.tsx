import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ICON_STROKE } from '@/lib/icons';
import { dropdownVariants } from '@/lib/motion';
import { BarItemFace, barItemClass } from './bar-item';
import type { NavItem } from './nav-items';

const PANEL_ID = 'mas-destinos';

type MoreMenuProps = {
  item: NavItem;
  /** The screen the person is on is one of the destinations under "Más". */
  isCurrent: boolean;
  /** Where the person stands, to mark it in the list. */
  pathname: string;
};

/**
 * "Más" of the phone bar: a button that opens the rest of the destinations in a panel over the
 * bar, so the bar stays the only one. Escape, a tap outside or choosing a destination closes it
 * and the focus goes back to the button.
 */
export function MoreMenu({ item, isCurrent, pathname }: MoreMenuProps) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('a[href]')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) close();
  };

  return (
    <div onKeyDown={onKeyDown} className="contents">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-current={isCurrent ? 'page' : undefined}
        onClick={() => setOpen((value) => !value)}
        className={barItemClass(false)}
      >
        <BarItemFace item={item} />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <m.div
              aria-hidden="true"
              onClick={close}
              className="fixed inset-0 -z-10 bg-foreground/30"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <m.div
              ref={panel}
              id={PANEL_ID}
              className="absolute inset-x-2 bottom-full mb-2 rounded-2xl bg-card p-2 shadow-raised inset-ring-1 inset-ring-border"
              {...dropdownVariants(reduced)}
            >
              <ul className="flex flex-col">
                {item.more?.map(({ to, label, icon: Icon }) => (
                  <li key={to}>
                    <Link
                      to={to}
                      onClick={() => setOpen(false)}
                      aria-current={pathname === to ? 'page' : undefined}
                      className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold hover:bg-muted aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold"
                    >
                      <Icon aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </m.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
