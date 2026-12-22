import { Search } from 'lucide-react';
import { useState } from 'react';
import { TextField } from '@/components/common/text-field';
import { Panel } from '@/components/layout/page-header';
import { type CustomerCard, customerIdOf } from '@/domain/customers/customer-book';
import type { OfficeActor } from '@/features/customers/block-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { useCustomerCard, useCustomerCards } from '@/features/customers/use-customer-book';
import { ICON_STROKE } from '@/lib/icons';
import type { ReloadableResource } from '@/lib/use-async-resource';
import { cn } from '@/lib/utils';
import { CustomerBookList } from './customer-book-list';
import { CustomerCardEditor } from './customer-card-editor';

type CustomerBookProps = {
  distributor: { id: string; name: string };
  actor: OfficeActor;
  /** False when the distributor is read-only: the book is read, nothing changes. */
  canWrite: boolean;
};

/** What the editor holds: a stored card, or the phone of a card to create. */
type Open = { card: CustomerCard | null; phone: string };

const NON_DIGITS = /\D/g;

/** The one card of a whole phone, as a list of none or one. */
function asList(
  found: ReloadableResource<CustomerCard | null>,
): ReloadableResource<CustomerCard[]> {
  if (found.status !== 'ready') return found;
  return { ...found, data: found.data ? [found.data] : [] };
}

/**
 * "Libreta" (PLAN 4.9): the cards of the callers of the distributor, for the owner and the
 * central. Phone: the list, and the editor in its place. Desktop: the list and the editor side by
 * side. A whole phone is looked up in the whole book; some digits filter the page shown.
 */
export function CustomerBook({ distributor, actor, canWrite }: CustomerBookProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Open | null>(null);
  const [now] = useState(() => new Date());
  const page = useCustomerCards(distributor.id);
  const found = useCustomerCard(distributor.id, query);
  const phone = customerIdOf(query);
  const reload = () => {
    page.reload();
    found.reload();
  };
  const close = () => setOpen(null);
  const rows = {
    distributorId: distributor.id,
    actor,
    canWrite,
    now,
    openPhone: open?.phone ?? null,
    onEdit: (card: CustomerCard) => setOpen({ card, phone: card.phone }),
    onRemoved: () => {
      if (open) close();
      reload();
    },
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_30rem] lg:items-start lg:gap-6">
      <div className={cn('flex min-w-0 flex-col gap-4', open && 'max-lg:hidden')}>
        <Panel dense className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-extrabold">{BOOK_COPY.heading(distributor.name)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{BOOK_COPY.lead}</p>
          </div>
          <TextField
            label={BOOK_COPY.searchLabel}
            name="bookSearch"
            type="search"
            inputMode="tel"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            hint={BOOK_COPY.searchHint}
            trailing={
              <Search
                aria-hidden="true"
                className="mr-3 size-5 text-muted-foreground"
                strokeWidth={ICON_STROKE}
              />
            }
          />
        </Panel>
        <CustomerBookList
          {...rows}
          cards={phone ? asList(found) : page}
          search={{ phone, digits: phone ? '' : query.replace(NON_DIGITS, '') }}
          onCreate={(newPhone) => setOpen({ card: null, phone: newPhone })}
        />
      </div>
      <div
        className={cn('lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)]', !open && 'max-lg:hidden')}
      >
        <Panel dense>
          {open ? (
            <CustomerCardEditor
              key={open.phone}
              distributorId={distributor.id}
              actor={actor}
              canWrite={canWrite}
              card={open.card}
              phone={open.phone}
              expiredSince={null}
              onSaved={() => {
                close();
                reload();
              }}
              onClose={close}
            />
          ) : (
            <p className="text-muted-foreground">{BOOK_COPY.pickHint}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
