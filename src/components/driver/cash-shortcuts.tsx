import { formatMoney } from '@/domain/money/format';
import { cashShortcuts } from '@/features/orders/delivery-payment';

type CashShortcutsProps = {
  totalCents: number;
  currency: string;
  /** The amount tapped, written the way it would be typed ("50.00"). */
  onPick: (text: string) => void;
};

/** "Justo" and the bills that cover the total: 56 px, like every press of the driver (ui-system). */
export function CashShortcuts({ totalCents, currency, onPick }: CashShortcutsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {cashShortcuts(totalCents).map((cents) => (
        <button
          key={cents}
          type="button"
          className="press min-h-14 rounded-lg px-4 font-bold tabular-nums motion-instant inset-ring-2 inset-ring-foreground"
          onClick={() => onPick((cents / 100).toFixed(2))}
        >
          {cents === totalCents ? 'Justo' : formatMoney(cents, currency)}
        </button>
      ))}
    </div>
  );
}
