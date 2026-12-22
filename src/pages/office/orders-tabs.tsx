import { cn } from '@/lib/utils';

export type OrdersTab = 'orders' | 'ratings' | 'blocked' | 'book';

const TABS: readonly { id: OrdersTab; label: string }[] = [
  { id: 'orders', label: 'En curso' },
  { id: 'ratings', label: 'Calificaciones' },
  { id: 'blocked', label: 'Bloqueadas' },
  { id: 'book', label: 'Libreta' },
];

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
    <div
      role="group"
      aria-label="Qué ver"
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={cn(
            'press min-h-11 shrink-0 rounded-full px-2.5 font-semibold whitespace-nowrap motion-instant sm:px-4',
            'inset-ring-[1.5px] inset-ring-input',
            'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
            'aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:inset-ring-foreground',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
