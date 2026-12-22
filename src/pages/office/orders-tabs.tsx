import { cn } from '@/lib/utils';

export type OrdersTab = 'orders' | 'ratings' | 'blocked' | 'book';

const TABS: readonly { id: OrdersTab; label: string }[] = [
  { id: 'orders', label: 'En curso' },
  { id: 'ratings', label: 'Calificaciones' },
  { id: 'blocked', label: 'Bloqueadas' },
  { id: 'book', label: 'Libreta' },
];

/**
 * On a narrow phone the row scrolls: the chosen tab is brought into view. One function for every
 * render, so React calls it only when the ref moves to another tab (or the row mounts).
 */
function scrollIntoRow(tab: HTMLButtonElement | null) {
  tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

type OrdersTabsProps = {
  value: OrdersTab;
  onChange: (tab: OrdersTab) => void;
};

/**
 * What the screen shows: the orders in progress, the ratings of the deliveries, the accounts
 * this distributor blocked, or its book of customers (PLAN 4.9).
 */
export function OrdersTabs({ value, onChange }: OrdersTabsProps) {
  return (
    <div className="relative -mx-4 sm:mx-0">
      <div
        role="group"
        aria-label="Qué ver"
        className="flex gap-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:flex-wrap sm:gap-1.5 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            ref={tab.id === value ? scrollIntoRow : undefined}
            type="button"
            aria-pressed={tab.id === value}
            onClick={() => onChange(tab.id)}
            className={cn(
              'press min-h-11 shrink-0 rounded-full px-2 font-semibold whitespace-nowrap motion-instant min-[375px]:px-2.5 sm:px-4',
              'inset-ring-[1.5px] inset-ring-input',
              'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
              'aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:inset-ring-foreground',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {/* Says there is more to the right when the row does not fit. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-linear-to-l from-surface-soft sm:hidden"
      />
    </div>
  );
}
