import { Button } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import { CUSTOMERS_QUERY_LIMIT, type CustomerCard } from '@/domain/customers/customer-book';
import { OfflineError } from '@/domain/tenancy/errors';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { OfficeActor } from '@/features/customers/block-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import type { ReloadableResource } from '@/lib/use-async-resource';
import { useOnlineStatus } from '@/lib/use-online-status';
import { CustomerCardRow } from './customer-card-row';

export type BookRows = {
  distributorId: string;
  actor: OfficeActor;
  canWrite: boolean;
  now: Date;
  /** The phone of the card open in the editor, if any. */
  openPhone: string | null;
  /** The phone of the card whose editor just closed: its "Editar" takes the focus back. */
  focusPhone: string | null;
  onFocused: () => void;
  onEdit: (card: CustomerCard) => void;
  onRemoved: () => void;
};

type CustomerBookListProps = BookRows & {
  /** The cards to show: a page of the book, or the one card of the phone searched. */
  cards: ReloadableResource<CustomerCard[]>;
  /** What was searched: a whole phone (one read) or some digits (only this page). */
  search: { phone: string | null; digits: string };
  onCreate: (phone: string) => void;
};

function ListSkeleton() {
  return (
    <LoadingRegion label="Cargando la libreta" className="flex flex-col gap-3">
      <Bone className="h-24 rounded-lg" />
      <Bone className="h-24 rounded-lg" />
      <Bone className="h-24 rounded-lg" />
    </LoadingRegion>
  );
}

function emptyCopy({ phone, digits }: CustomerBookListProps['search']) {
  if (phone) return { title: BOOK_COPY.noCard(formatPhone(phone)) };
  if (digits) return { title: BOOK_COPY.noMatchTitle, description: BOOK_COPY.noMatch };
  return { title: BOOK_COPY.empty, description: BOOK_COPY.emptyHint };
}

/** The cards of the book (latest first), with what to say when there are none. */
export function CustomerBookList(props: CustomerBookListProps) {
  const { cards, search, onCreate, openPhone, focusPhone, ...rows } = props;
  const isOnline = useOnlineStatus();
  if (cards.status === 'error') {
    const isOffline = !isOnline || cards.error instanceof OfflineError;
    return (
      <ErrorState
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar la libreta.'}
        description={
          isOffline
            ? 'Para ver la libreta necesitas internet. Vuelve a intentar cuando regrese la señal.'
            : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
        }
        onRetry={cards.reload}
        error={cards.error}
        className="rounded-lg"
      />
    );
  }
  if (cards.status !== 'ready') return <ListSkeleton />;
  const shown = search.digits
    ? cards.data.filter((card) => card.phone.includes(search.digits))
    : cards.data;
  if (shown.length === 0) {
    const { phone } = search;
    return (
      <Panel dense>
        <EmptyState
          {...emptyCopy(search)}
          {...(phone && rows.canWrite
            ? {
                action: (
                  <Button variant="line" onClick={() => onCreate(phone)}>
                    {BOOK_COPY.create}
                  </Button>
                ),
              }
            : {})}
        />
      </Panel>
    );
  }
  const isCapped = !search.phone && cards.data.length >= CUSTOMERS_QUERY_LIMIT;
  return (
    <Panel dense className="flex flex-col gap-2">
      <ul aria-label="Fichas de la libreta" className="flex flex-col divide-y">
        {shown.map((card) => (
          <CustomerCardRow
            key={card.id}
            card={card}
            isOpen={openPhone === card.phone}
            takesFocus={focusPhone === card.phone}
            {...rows}
          />
        ))}
      </ul>
      {isCapped && (
        <p className="text-sm text-muted-foreground">{BOOK_COPY.pageCap(cards.data.length)}</p>
      )}
    </Panel>
  );
}
