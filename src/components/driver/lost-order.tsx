import { Undo2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { ICON_STROKE } from '@/lib/icons';
import { CallCentral } from './call-central';
import { DriverPanel } from './driver-panel';

export const LOST_ORDER_MESSAGE = 'Este pedido ya no es tuyo: la central lo cambió.';

type LostOrderProps = { centralPhone: string; onBack: () => void };

/** The order in hand was cancelled or given to someone else: say it, offer the call, go back. */
export function LostOrder({ centralPhone, onBack }: LostOrderProps) {
  return (
    <DriverPanel label="Pedido cambiado" className="flex max-w-2xl flex-col items-start gap-4">
      <InlineAlert tone="error">{LOST_ORDER_MESSAGE}</InlineAlert>
      <p className="font-semibold">Si no sabes por qué, pregúntale a la central.</p>
      <CallCentral phone={centralPhone} className="w-full sm:w-auto" />
      <Button variant="ink" size="lg" className="h-14 w-full rounded-lg sm:w-auto" onClick={onBack}>
        <Undo2 aria-hidden="true" strokeWidth={ICON_STROKE} />
        Volver a los pendientes
      </Button>
    </DriverPanel>
  );
}
