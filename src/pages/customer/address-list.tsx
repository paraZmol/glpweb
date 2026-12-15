import { MapPin, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { formatCoordinates } from '@/domain/geo/coordinates';
import type { Address } from '@/domain/tenancy/types';
import { removeAddress } from '@/features/auth/auth-actions';
import { describeTenancyError } from '@/features/tenancy/tenancy-messages';
import { ICON_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type AddressListProps = {
  uid: string;
  addresses: readonly Address[];
  onEdit: (address: Address) => void;
  /** Called after a delete (also a failed one), to read the list again. */
  onChanged: () => void;
};

/** The addresses of the account, each with its edit and delete (PLAN 4.1). */
export function AddressList({ uid, addresses, onEdit, onChanged }: AddressListProps) {
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  const [asking, setAsking] = useState<string | null>(null);

  const remove = (address: Address) =>
    void run(async () => {
      try {
        await removeAddress(uid, address.id);
        toast.success(`Borramos "${address.label}".`);
        setAsking(null);
      } catch (error) {
        toast.error(describeTenancyError(error));
      } finally {
        onChanged();
      }
    });

  return (
    <ul aria-label="Tus direcciones" className="flex flex-col divide-y">
      {addresses.map((address) => (
        <li key={address.id} className="py-4 first:pt-0 last:pb-0">
          <article className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <span className="hidden size-11 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-text lg:grid">
              <MapPin aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-bold wrap-anywhere">{address.label}</h3>
              <p className="wrap-anywhere">{address.addressLine}</p>
              {address.reference && (
                <p className="text-sm text-muted-foreground wrap-anywhere">{address.reference}</p>
              )}
              <p className="text-sm text-muted-foreground tabular-nums">
                Coordenadas: {formatCoordinates(address.location)}
              </p>
            </div>
            {asking !== address.id && (
              <div className="flex gap-3">
                <Button variant="line" size="sm" onClick={() => onEdit(address)}>
                  <Pencil aria-hidden="true" strokeWidth={ICON_STROKE} />
                  Editar<span className="sr-only"> {address.label}</span>
                </Button>
                <Button variant="quiet" size="sm" onClick={() => setAsking(address.id)}>
                  <Trash2 aria-hidden="true" strokeWidth={ICON_STROKE} />
                  Borrar<span className="sr-only"> {address.label}</span>
                </Button>
              </div>
            )}
          </article>
          {asking === address.id && (
            <ConfirmPanel
              className="mt-3"
              title={`¿Borrar "${address.label}"?`}
              actions={
                <>
                  <Button variant="line" onClick={() => setAsking(null)}>
                    Conservarla
                  </Button>
                  <Button
                    variant="ink"
                    loading={isRunning}
                    loadingLabel="Borrando…"
                    disabled={!isOnline}
                    onClick={() => remove(address)}
                  >
                    Borrar dirección
                  </Button>
                </>
              }
            >
              <p className="mt-1 text-muted-foreground">
                Se borra de tu cuenta. Los pedidos que ya hiciste no cambian.
              </p>
              {!isOnline && (
                <p className="mt-2 text-sm font-semibold">
                  Sin conexión: no se puede borrar ahora.
                </p>
              )}
            </ConfirmPanel>
          )}
        </li>
      ))}
    </ul>
  );
}
