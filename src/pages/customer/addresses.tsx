import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { PageHeader, Panel } from '@/components/layout/page-header';
import { MAX_ADDRESSES_PER_USER } from '@/domain/tenancy/constants';
import { OfflineError } from '@/domain/tenancy/errors';
import type { Address } from '@/domain/tenancy/types';
import { useAccount } from '@/features/account/account-context';
import { useAddresses } from '@/features/addresses/use-addresses';
import { ICON_STROKE } from '@/lib/icons';
import { usePageTitle } from '@/lib/page-title';
import { useLastReady } from '@/lib/use-last-ready';
import { useOnlineStatus } from '@/lib/use-online-status';
import { AddressFormPanel } from './address-form-panel';
import { AddressList } from './address-list';

/** What the panel is doing: a new address, an existing one, or just listing. */
type Editing = { address: Address | null } | null;

function AddButton({ onClick, isFirst = false }: { onClick: () => void; isFirst?: boolean }) {
  return (
    <Button variant={isFirst ? 'primary' : 'ink'} onClick={onClick}>
      <Plus aria-hidden="true" strokeWidth={ICON_STROKE} />
      {isFirst ? 'Añadir mi primera dirección' : 'Añadir dirección'}
    </Button>
  );
}

/**
 * `/direcciones` (PLAN 4.1): up to ten places where the customer receives the gas, each with a
 * name, the address as written, a reference and a pin on the map. The pin is what the
 * distributor reads to see who covers it and where to go.
 */
export function AddressesPage() {
  usePageTitle('Tus direcciones');
  const { session } = useAccount();
  const isOnline = useOnlineStatus();
  const resource = useAddresses(session.uid);
  const { data: addresses } = useLastReady(resource, session.uid);
  const [editing, setEditing] = useState<Editing>(null);

  const saved = (message: string) => {
    toast.success(message);
    setEditing(null);
    resource.reload();
  };
  const isFull = (addresses?.length ?? 0) >= MAX_ADDRESSES_PER_USER;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tus direcciones."
        lead="Dónde quieres recibir tu gas. Marca el punto en el mapa: así la distribuidora sabe si llega hasta ti y a dónde ir."
        aside={
          addresses &&
          addresses.length > 0 &&
          !editing &&
          !isFull && <AddButton onClick={() => setEditing({ address: null })} />
        }
      />
      {resource.status === 'error' && !addresses ? (
        <ErrorState
          title={isOnline ? 'No pudimos cargar tus direcciones.' : 'Sin conexión.'}
          description={
            !isOnline || resource.error instanceof OfflineError
              ? 'Para ver tus direcciones necesitas internet. Vuelve a intentar cuando regrese la señal.'
              : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
          }
          onRetry={resource.reload}
          error={resource.error}
          className="rounded-lg"
        />
      ) : !addresses ? (
        <LoadingRegion label="Cargando tus direcciones">
          <Bone className="h-56 rounded-lg" />
        </LoadingRegion>
      ) : editing ? (
        <Panel>
          <AddressFormPanel
            key={editing.address?.id ?? 'new'}
            uid={session.uid}
            address={editing.address}
            onSaved={saved}
            onCancel={() => setEditing(null)}
          />
        </Panel>
      ) : (
        <Panel>
          {addresses.length === 0 ? (
            <EmptyState
              title="Todavía no guardas direcciones."
              description="Guarda dónde recibes tu gas y la próxima vez pedirás en un toque."
              action={<AddButton isFirst onClick={() => setEditing({ address: null })} />}
            />
          ) : (
            <AddressList
              uid={session.uid}
              addresses={addresses}
              onEdit={(address) => setEditing({ address })}
              onChanged={resource.reload}
            />
          )}
          {isFull && (
            <InlineAlert tone="info" className="mt-4">
              Llegaste al máximo de {MAX_ADDRESSES_PER_USER} direcciones. Borra una para añadir
              otra.
            </InlineAlert>
          )}
        </Panel>
      )}
    </div>
  );
}
