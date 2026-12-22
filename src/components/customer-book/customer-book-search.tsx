import { Search } from 'lucide-react';
import { CHIP_CLASS } from '@/components/catalog/weight-choice';
import { TextField } from '@/components/common/text-field';
import { Panel } from '@/components/layout/page-header';
import { PERUVIAN_MOBILE_DIGITS } from '@/domain/tenancy/contact';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

// The chips are toggles that filter (aria-pressed), drawn like the chosen chip of a choice.
const PRESSED =
  'aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:inset-ring-foreground';
const NON_DIGITS = /\D/g;
const FOCUS =
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid';

type CustomerBookSearchProps = {
  distributorName: string;
  query: string;
  onQuery: (query: string) => void;
  /** A whole phone is being looked up in the whole book. */
  isSearching: boolean;
  /** Cards of the page a year without orders; the filter only shows when there are some. */
  expiredCount: number;
  onlyExpired: boolean;
  onOnlyExpired: (onlyExpired: boolean) => void;
};

/**
 * The head of the book: what it is (legal §3b), the search by phone (only its nine digits) and
 * "Vencidas (N)".
 */
export function CustomerBookSearch(props: CustomerBookSearchProps) {
  const { distributorName, query, onQuery, isSearching, expiredCount } = props;
  const { onlyExpired, onOnlyExpired } = props;
  const chip = (isExpired: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={onlyExpired === isExpired}
      onClick={() => onOnlyExpired(isExpired)}
      className={cn(CHIP_CLASS, PRESSED, FOCUS, 'shrink-0 whitespace-nowrap')}
    >
      {label}
    </button>
  );

  return (
    <Panel dense className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-extrabold">{BOOK_COPY.heading(distributorName)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{BOOK_COPY.lead}</p>
      </div>
      <TextField
        label={BOOK_COPY.searchLabel}
        name="bookSearch"
        type="search"
        inputMode="tel"
        autoComplete="off"
        maxLength={PERUVIAN_MOBILE_DIGITS}
        value={query}
        onChange={(event) => onQuery(event.target.value.replace(NON_DIGITS, ''))}
        hint={<span role="status">{isSearching ? BOOK_COPY.searching : BOOK_COPY.searchHint}</span>}
        trailing={
          <Search
            aria-hidden="true"
            className="mr-3 size-5 text-muted-foreground"
            strokeWidth={ICON_STROKE}
          />
        }
      />
      {expiredCount > 0 && (
        <div role="group" aria-label="Qué fichas ver" className="flex flex-wrap gap-2">
          {chip(false, BOOK_COPY.filterAll)}
          {chip(true, BOOK_COPY.filterExpired(expiredCount))}
        </div>
      )}
    </Panel>
  );
}
