import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextLink } from '@/components/common/text-link';
import { REFUSALS, ORDER_BUTTON, underButtonNotice } from '@/features/orders/order-copy';
import type { OrderForm } from '@/features/orders/use-order-form';
import { customerOrdersPath } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';

const OFFLINE_TEXT = 'Sin conexión: para hacer el pedido necesitas internet.';
const CHANGED_TEXT =
  'Los precios o los productos cambiaron mientras armabas tu pedido. Revisa el total y vuelve a tocar «Hacer pedido».';

type SubmitAreaProps = {
  form: OrderForm;
  slug: string;
  distributorName: string;
  maxCylinders: number;
  hasProducts: boolean;
};

/** What stops the order, if anything, then the one button and the line the law asks under it. */
export function SubmitArea({
  form,
  slug,
  distributorName,
  maxCylinders,
  hasProducts,
}: SubmitAreaProps) {
  const isOnline = useOnlineStatus();
  const { problem } = form;
  const cannot = !hasProducts || form.totalCents === null || form.isOutside || !form.selected;
  return (
    <>
      {form.isOverLimit && (
        <InlineAlert tone="error">
          {REFUSALS.tooManyCylinders(distributorName, maxCylinders)}
        </InlineAlert>
      )}
      {problem?.kind === 'changed' && <InlineAlert tone="info">{CHANGED_TEXT}</InlineAlert>}
      {problem?.kind === 'failed' && <InlineAlert tone="error">{problem.text}</InlineAlert>}
      {problem?.kind === 'alive' && (
        <InlineAlert tone="info">
          {problem.text}{' '}
          <TextLink to={customerOrdersPath(slug)}>Ver mi pedido</TextLink>
        </InlineAlert>
      )}
      {!isOnline && <InlineAlert tone="info">{OFFLINE_TEXT}</InlineAlert>}
      <Button
        size="lg"
        loading={form.isSending}
        loadingLabel="Enviando tu pedido…"
        disabled={cannot || !isOnline}
        onClick={form.send}
      >
        {ORDER_BUTTON}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {underButtonNotice(distributorName)}
      </p>
    </>
  );
}
