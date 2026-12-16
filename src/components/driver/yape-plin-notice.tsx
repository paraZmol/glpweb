import { InlineAlert } from '@/components/common/inline-alert';
import { formatPhone } from '@/domain/tenancy/contact-links';

/**
 * What the driver reads when the customer pays with Yape or Plin (avisos-pedidos §9.2, PLAN 5.4):
 * the distributor's number when it gave one; otherwise, that it gave none. Hornilla does not
 * check the payment: the driver records it.
 */
export function YapePlinNotice({
  phone,
  distributorName,
}: {
  phone: string | null;
  distributorName: string;
}) {
  if (phone === null) {
    return (
      <InlineAlert tone="info">
        Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.
      </InlineAlert>
    );
  }
  return (
    <InlineAlert tone="info">
      <p className="text-lg font-extrabold">
        Yape o Plin al <span className="tabular-nums whitespace-nowrap">{formatPhone(phone)}</span>{' '}
        (de {distributorName}).
      </p>
      <p>Confirma en tu celular que el pago llegó antes de marcarlo como pagado.</p>
    </InlineAlert>
  );
}
