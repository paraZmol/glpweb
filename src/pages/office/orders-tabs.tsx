import { cn } from '@/lib/utils';

export type OrdersTab = 'orders' | 'ratings' | 'blocked';

const TABS: readonly { id: OrdersTab; label: string }[] = [
  { id: 'orders', label: 'En curso' },
  { id: 'ratings', label: 'Calificaciones' },
  { id: 'blocked', label: 'Cuentas bloqueadas' },
];

type OrdersTabsProps = {
  value: OrdersTab;
  onChange: (tab: OrdersTab) => void;
};

/**
 * What the screen shows: the orders in progress, the ratings of the deliveries, or the accounts
 * this distributor blocked.
 */
export function OrdersTabs({ value, onChange }: OrdersTabsProps) {
  return (
    <div role="group" aria-label="Qué ver" className="flex flex-wrap gap-2">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={cn(
            'press min-h-11 rounded-full px-4 font-semibold motion-instant',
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
