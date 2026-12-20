import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Check } from 'lucide-react';
import { type FocusEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ICON_STROKE } from '@/lib/icons';
import { focusHeadingWhenShown } from '@/lib/focus-heading';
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
 * and the focus goes back to the button; tabbing out of the panel closes it. After choosing a
 * destination the focus lands on the heading of the new page (a route change moves none today).
 */
export function MoreMenu({ item, isCurrent, pathname }: MoreMenuProps) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const isGoing = useRef(false);
  const currentLabel = item.more?.find((inner) => inner.to === pathname)?.label;

  useEffect(() => {
    if (!open) return undefined;
    isGoing.current = false;
    // In the panel's first frame, not in the tap: focusing at once forces the layout of the
    // panel inside the tap's own task, one long task on a slow phone.
    const frame = requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLElement>('a[href]')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // The destination chosen from the panel: its heading takes the focus once it is on screen.
  useEffect(() => {
    if (!isGoing.current || !pathname) return undefined;
    isGoing.current = false;
    return focusHeadingWhenShown();
  }, [pathname]);

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) close();
  };
  // Focus that moves to something outside the button and the panel leaves the panel open for no one.
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  };

  return (
    <div onKeyDown={onKeyDown} onBlur={onBlur} className="contents">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-current={isCurrent ? 'page' : undefined}
        aria-label={currentLabel ? `${item.label}, ahora en ${currentLabel}` : undefined}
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
                {item.more?.map(({ to, label, icon: Icon, detail }) => {
                  const isHere = pathname === to;
                  return (
                    <li key={to}>
                      <Link
                        to={to}
                        onClick={() => {
                          isGoing.current = true;
                          setOpen(false);
                        }}
                        aria-current={isHere ? 'page' : undefined}
                        className="flex min-h-14 items-center gap-3 rounded-xl px-3 hover:bg-muted aria-[current=page]:bg-primary-soft"
                      >
                        <Icon
                          aria-hidden="true"
                          className="size-5 shrink-0"
                          strokeWidth={ICON_STROKE}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{label}</span>
                          {detail && (
                            <span className="block text-sm font-normal text-muted-foreground">
                              {detail}
                            </span>
                          )}
                        </span>
                        {isHere && (
                          <>
                            <Check
                              aria-hidden="true"
                              className="size-5 shrink-0 text-primary-text"
                              strokeWidth={ICON_STROKE}
                            />
                            <span className="sr-only">(estás aquí)</span>
                          </>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </m.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
