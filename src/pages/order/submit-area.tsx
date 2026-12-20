import { Phone } from 'lucide-react';
import { Button, buttonClassName } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextLink } from '@/components/common/text-link';
import { formatPhone, telHref } from '@/domain/tenancy/contact-links';
import { ICON_STROKE } from '@/lib/icons';
import { REFUSALS, ORDER_BUTTON, underButtonNotice } from '@/features/orders/order-copy';
import type { OrderForm } from '@/features/orders/use-order-form';
import { customerOrdersPath } from '@/lib/routes';
import { useLongWait } from '@/lib/use-long-wait';
import { useOnlineStatus } from '@/lib/use-online-status';

const OFFLINE_TEXT = 'Sin conexión: para hacer el pedido necesitas internet.';
/** A send with no answer after this long says so: a spinner alone reads as a frozen screen. */
const SLOW_SEND_MS = 8_000;
const SLOW_TEXT =
  'Tu pedido está tardando más de lo normal. No cierres esta pantalla: apenas llegue la respuesta, verás la confirmación.';
const CHANGED_TEXT =
  'Los precios o los productos cambiaron mientras armabas tu pedido. Revisa el total y vuelve a tocar «Hacer pedido».';

type SubmitAreaProps = {
  form: OrderForm;
  slug: string;
  distributorName: string;
  /** Where the order goes by phone when the app cannot send it. */
  contactPhone: string;
  maxCylinders: number;
  hasProducts: boolean;
};

/** What stops the order, if anything, then the one button and the line the law asks under it. */
export function SubmitArea({
  form,
  slug,
  distributorName,
  contactPhone,
  maxCylinders,
  hasProducts,
}: SubmitAreaProps) {
  const isOnline = useOnlineStatus();
  const isSlow = useLongWait(form.isSending, SLOW_SEND_MS);
  const { problem } = form;
  const callHref = telHref(contactPhone);
  const cannot = !hasProducts || form.totalCents === null || form.isOutside || !form.selected;
  return (
    <>
      {form.isOverLimit && (
        <InlineAlert tone="error">
          {REFUSALS.tooManyCylinders(distributorName, maxCylinders)}
        </InlineAlert>
      )}
      {problem?.kind === 'changed' && <InlineAlert tone="info">{CHANGED_TEXT}</InlineAlert>}
      {problem?.kind === 'failed' && (
        <InlineAlert tone="error">
          {problem.text}
          {problem.canCall && callHref && (
            <a
              href={callHref}
              className={buttonClassName({ variant: 'line', className: 'mt-3 flex w-full' })}
            >
              <Phone aria-hidden="true" strokeWidth={ICON_STROKE} />
              Llamar al <span className="tabular-nums">{formatPhone(contactPhone)}</span>
            </a>
          )}
        </InlineAlert>
      )}
      {problem?.kind === 'alive' && (
        <InlineAlert tone="info">
          {problem.text} <TextLink to={customerOrdersPath(slug)}>Ver mi pedido</TextLink>
        </InlineAlert>
      )}
      {!isOnline && <InlineAlert tone="info">{OFFLINE_TEXT}</InlineAlert>}
      <Button
        id="hacer-pedido"
        className="scroll-mt-80 scroll-mb-[calc(var(--bottom-nav-height)+1rem)]"
        size="lg"
        loading={form.isSending}
        loadingLabel="Enviando tu pedido…"
        disabled={cannot || !isOnline}
        onClick={form.send}
      >
        {ORDER_BUTTON}
      </Button>
      {/* Under the button: the finger stays on it and the notice does not push it down. */}
      {isSlow && <InlineAlert tone="info">{SLOW_TEXT}</InlineAlert>}
      <p className="text-center text-sm text-muted-foreground">
        {underButtonNotice(distributorName)}
      </p>
    </>
  );
}
