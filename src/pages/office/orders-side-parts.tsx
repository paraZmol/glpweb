import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { EmptyState } from '@/components/common/state-views';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';
import { shortOrderId } from '@/features/orders/office-board';

/** The order that was open left the board meanwhile. */
export function Missing({ notice, onClose }: { notice: string | null; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {notice && <InlineAlert tone="error">{notice}</InlineAlert>}
      <EmptyState
        title="Este pedido ya no está en curso."
        description="Se entregó, se canceló o alguien más lo cambió. El tablero ya se actualizó."
        action={
          <Button variant="line" onClick={onClose}>
            Volver al tablero
          </Button>
        }
      />
    </div>
  );
}

/** «Entendido» of a notice that stays: a button of 44 px instead of the small cross. */
const UNDERSTOOD_BUTTON = 'h-11! px-4! text-sm! font-semibold!';

type Placed = {
  orderId: string;
  isCardGone: boolean;
  /** «Entendido» takes the keyboard here: the button goes with the notice. */
  onUnderstood: () => void;
};

/**
 * The order taken by phone, said once. If the card seen at the lookup was deleted meanwhile
 * (legal §3b), one notice says both and stays until «Entendido»: two would cover the panel.
 */
export function announcePlaced({ orderId, isCardGone, onUnderstood }: Placed) {
  const order = shortOrderId(orderId);
  if (!isCardGone) return void toast.success(`Registraste el pedido ${order}.`);
  toast.warning(PHONE_BOOK_COPY.cardGone(order), {
    duration: Infinity,
    action: { label: 'Entendido', onClick: onUnderstood },
    classNames: { actionButton: UNDERSTOOD_BUTTON },
  });
}
