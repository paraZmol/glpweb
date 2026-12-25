import { useCallback, useEffect, useRef, useState } from 'react';
import { Panel } from '@/components/layout/page-header';
import { type CustomerCard, customerIdOf, expiredSinceOf } from '@/domain/customers/customer-book';
import type { OfficeActor } from '@/features/customers/block-actions';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { useCustomerCard, useCustomerCards } from '@/features/customers/use-customer-book';
import { useFitToWindow } from '@/lib/use-fit-to-window';
import { useKeptResource } from '@/lib/use-last-ready';
import { cn } from '@/lib/utils';
import { asList, onlyExpiredOf } from './book-lists';
import { CustomerBookList } from './customer-book-list';
import { CustomerBookSearch } from './customer-book-search';
import { CustomerCardEditor } from './customer-card-editor';

type CustomerBookProps = {
  distributor: { id: string; name: string };
  actor: OfficeActor;
  /** False when the distributor is read-only: the book is read, nothing changes. */
  canWrite: boolean;
};

/** What the editor holds: a stored card, or the phone of a card to create. */
type Open = { card: CustomerCard | null; phone: string };

/**
 * "Libreta" (PLAN 4.9): the cards of the callers of the distributor, for the owner and the
 * central. Phone: the list, and the editor in its place. Desktop: the list and the editor side by
 * side. A whole phone is looked up in the whole book; some digits filter the page shown.
 */
export function CustomerBook({ distributor, actor, canWrite }: CustomerBookProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Open | null>(null);
  const [onlyExpired, setOnlyExpired] = useState(false);
  // The card whose editor just closed: its "Editar" takes the focus back.
  const [focusPhone, setFocusPhone] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const searchRef = useRef<HTMLInputElement>(null);
  // Asks the search for the focus once the list is painted again: on a phone it is hidden while
  // the editor is open, and a hidden field cannot take it (ux-reviewer, 2026-12-23).
  const [searchFocusTurn, setSearchFocusTurn] = useState(0);
  useEffect(() => {
    if (searchFocusTurn > 0) searchRef.current?.focus();
  }, [searchFocusTurn]);
  const fitRef = useFitToWindow<HTMLDivElement>();
  const phone = customerIdOf(query);
  // Read again on a return or after a change: the list stays on screen meanwhile (its open
  // question, its focus), instead of turning back into its skeleton.
  const page = useKeptResource(useCustomerCards(distributor.id), distributor.id);
  const found = useKeptResource(
    useCustomerCard(distributor.id, query),
    phone ? `${distributor.id}:${phone}` : null,
  );
  const expired = onlyExpiredOf(page, now);
  const expiredCount = expired.status === 'ready' ? expired.data.length : 0;
  const isOnlyExpired = onlyExpired && expiredCount > 0;
  const onFocused = useCallback(() => setFocusPhone(null), []);
  const reload = () => {
    page.reload();
    found.reload();
  };
  // Back to the list: the focus returns to the row of the card (none to return to when nothing
  // was created).
  const close = (isSaved: boolean) => {
    if (open && (open.card || isSaved)) setFocusPhone(open.phone);
    setOpen(null);
  };
  const rows = {
    distributorId: distributor.id,
    actor,
    canWrite,
    now,
    openPhone: open?.phone ?? null,
    focusPhone,
    onFocused,
    onEdit: (card: CustomerCard) => setOpen({ card, phone: card.phone }),
    // The row is gone: the keyboard goes back to the search, at the head of the list.
    onRemoved: () => {
      if (open) setOpen(null);
      setSearchFocusTurn((turn) => turn + 1);
      reload();
    },
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_30rem] lg:items-start lg:gap-6">
      <div className={cn('flex min-w-0 flex-col gap-4', open && 'max-lg:hidden')}>
        <CustomerBookSearch
          distributorName={distributor.name}
          fieldRef={searchRef}
          query={query}
          onQuery={(next) => {
            setQuery(next);
            // Another whole number is another person: the card open before closes. A whole number
            // is looked up in the whole book, so "Vencidas" goes off rather than stay lit over it.
            const nextPhone = customerIdOf(next);
            if (nextPhone) setOnlyExpired(false);
            if (open && nextPhone && nextPhone !== open.phone) setOpen(null);
          }}
          isSearching={phone !== null && found.status === 'loading'}
          expiredCount={expiredCount}
          onlyExpired={isOnlyExpired}
          onOnlyExpired={setOnlyExpired}
        />
        <CustomerBookList
          {...rows}
          cards={phone ? asList(found) : isOnlyExpired ? expired : page}
          search={{ phone, digits: phone ? '' : query }}
          onCreate={(newPhone) => setOpen({ card: null, phone: newPhone })}
        />
      </div>
      {/* Taller than the window with a long card: it scrolls on its own, "Guardar ficha" in reach.
          Another card starts at its top (a key per card: its scroll does not carry over). What
          scrolls into view stops above the pinned "Guardar ficha", never under it: the consent box
          reached with the keyboard or a tap stays in sight (CI, 2026-12-25). */}
      <div
        key={open?.phone ?? ''}
        ref={fitRef}
        className={cn(
          'lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)] lg:-m-2 lg:max-h-[calc(100dvh-var(--top-inset)-2rem)] lg:overflow-y-auto lg:scroll-pb-32 lg:p-2',
          !open && 'max-lg:hidden',
        )}
      >
        <Panel dense>
          {open ? (
            <CustomerCardEditor
              key={open.phone}
              distributorId={distributor.id}
              distributorName={distributor.name}
              actor={actor}
              canWrite={canWrite}
              card={open.card}
              phone={open.phone}
              expiredSince={open.card ? expiredSinceOf(open.card, now) : null}
              onSaved={() => {
                close(true);
                reload();
              }}
              onClose={() => close(false)}
              onGone={rows.onRemoved}
            />
          ) : (
            <p className="text-muted-foreground">{BOOK_COPY.pickHint}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
