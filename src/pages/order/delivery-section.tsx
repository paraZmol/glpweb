import { toast } from 'sonner';
import { InlineAlert } from '@/components/common/inline-alert';
import { AddressChoice } from '@/components/orders/address-choice';
import { ContactFields } from '@/components/orders/contact-fields';
import type { Address } from '@/domain/tenancy/types';
import { REFUSALS } from '@/features/orders/order-copy';
import type { OrderForm } from '@/features/orders/use-order-form';
import { AddressFormPanel } from '@/pages/customer/address-form-panel';

type DeliverySectionProps = {
  form: OrderForm;
  uid: string;
  distributorName: string;
  addresses: readonly Address[];
  isAdding: boolean;
  onAdd: () => void;
  /** An address was saved: read the list again; its toast is the form's own. */
  onAdded: () => void;
  onStopAdding: () => void;
  /** With no address at all, the form's "Cancelar" leaves the order instead. */
  onLeave: () => void;
};

/** Step two: where the gas goes and who receives it, with the form of a new address in place. */
export function DeliverySection({
  form,
  uid,
  distributorName,
  addresses,
  isAdding,
  onAdd,
  onAdded,
  onStopAdding,
  onLeave,
}: DeliverySectionProps) {
  const isFirst = addresses.length === 0;
  return (
    <section aria-labelledby="entrega" className="flex flex-col gap-4">
      <h2 id="entrega" className="text-[1.75rem] font-extrabold lg:text-3xl">
        ¿Dónde lo recibes?
      </h2>
      {isFirst || isAdding ? (
        <div className="rounded-xl bg-card p-5 shadow-card lg:p-6">
          {isFirst && (
            <p className="mb-4 text-muted-foreground">
              Todavía no tienes direcciones. Marca dónde recibes tu gas y seguimos con tu pedido.
            </p>
          )}
          <AddressFormPanel
            uid={uid}
            address={null}
            onSaved={(message) => {
              toast.success(message);
              form.selectNewest();
              onAdded();
            }}
            onCancel={isFirst ? onLeave : onStopAdding}
          />
        </div>
      ) : (
        <>
          <AddressChoice
            addresses={addresses}
            selectedId={form.selected?.id ?? null}
            onSelect={form.setAddressId}
            onAdd={onAdd}
            isOutside={form.isOutsideAddress}
          />
          {form.isOutside && (
            <InlineAlert tone="error">{REFUSALS.outOfCoverage(distributorName)}</InlineAlert>
          )}
          <ContactFields value={form.contact} errors={form.errors} onChange={form.setContact} />
        </>
      )}
    </section>
  );
}
