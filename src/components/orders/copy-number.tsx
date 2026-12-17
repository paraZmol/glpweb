import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { copyFailed, NUMBER_COPIED } from '@/features/orders/payment-copy';
import { ICON_STROKE } from '@/lib/icons';

/**
 * "Copiar número" (48 px): the digits go to the clipboard, ready for the Yape or Plin app. Where
 * the browser does not allow it (no clipboard, or refused), it asks to note the number by hand.
 */
export function CopyNumber({ phone }: { phone: string }) {
  const copy = () => {
    // `navigator.clipboard` is missing outside a secure page: that is a refusal too.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(phone))
      .then(
        () => toast.success(NUMBER_COPIED),
        () => toast.error(copyFailed(phone)),
      );
  };
  return (
    <Button type="button" variant="line" size="md" className="self-start" onClick={copy}>
      <Copy aria-hidden="true" strokeWidth={ICON_STROKE} />
      Copiar número
    </Button>
  );
}
