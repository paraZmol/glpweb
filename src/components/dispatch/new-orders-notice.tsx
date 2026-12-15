import { newOrdersText } from '@/features/orders/held-orders';
import { Button } from '@/components/common/button';

type NewOrdersNoticeProps = {
  count: number;
  onShow: () => void;
};

/**
 * Orders arrived while the person reads another one: the board does not move under their cursor,
 * it says so and waits. The region is always there so a screen reader hears it appear.
 */
export function NewOrdersNotice({ count, onShow }: NewOrdersNoticeProps) {
  return (
    <div role="status" className="min-h-0">
      {count > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 rounded-lg bg-flame-soft px-4 py-1 text-sm font-semibold text-flame-text">
          {newOrdersText(count)}
          <Button variant="quiet" size="sm" onClick={onShow}>
            Mostrar pedidos nuevos
          </Button>
        </p>
      )}
    </div>
  );
}
