import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { OrderLine } from '@/domain/orders/lines';
import { describeOrderError } from '@/features/orders/order-messages';
import { type RepeatPlan, planRepeat } from '@/features/orders/repeat-cart';
import { ICON_STROKE } from '@/lib/icons';
import { orderPath } from '@/lib/routes';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type RepeatOrderButtonProps = {
  distributor: { id: string; slug: string };
  lines: readonly OrderLine[];
  className?: string;
};

/**
 * "Pedir lo mismo": looks at what the distributor sells today and opens the order form with
 * those products chosen. It never sends the order. What is no longer sold is said first, and
 * the person decides whether to go on with the rest.
 */
export function RepeatOrderButton({ distributor, lines, className }: RepeatOrderButtonProps) {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [partial, setPartial] = useState<RepeatPlan | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const go = (plan: RepeatPlan) => void navigate(orderPath(distributor.slug, plan.cart));
  const repeat = () =>
    void run(async () => {
      setFailure(null);
      try {
        const plan = await planRepeat(distributor.id, lines);
        if (plan.dropped.length === 0) go(plan);
        else setPartial(plan);
      } catch (error) {
        setFailure(describeOrderError(error));
      }
    });

  return (
    <div className={className}>
      <Button variant="line" size="sm" loading={isRunning} disabled={!isOnline} onClick={repeat}>
        <RotateCw aria-hidden="true" strokeWidth={ICON_STROKE} />
        Pedir lo mismo
      </Button>
      {failure && (
        <InlineAlert tone="error" className="mt-3">
          {failure}
        </InlineAlert>
      )}
      {partial && (
        <InlineAlert tone="info" className="mt-3">
          <p>Ya no se vende como la última vez:</p>
          <ul className="my-1 list-disc pl-5">
            {partial.dropped.map((line) => (
              <li key={`${line.productId}-${line.saleMode}`}>
                {line.name} · {line.brand},{' '}
                {line.saleMode === 'full' ? 'balón completo' : 'recarga'}
              </li>
            ))}
          </ul>
          {partial.cart === '' ? (
            <p>No queda nada de ese pedido para repetir.</p>
          ) : (
            <Button variant="ink" size="sm" className="mt-2" onClick={() => go(partial)}>
              Seguir con lo demás
            </Button>
          )}
        </InlineAlert>
      )}
    </div>
  );
}
