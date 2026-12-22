import { CalendarX, MapPin, MapPinOff } from 'lucide-react';
import { StateChip } from '@/components/common/state-chip';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { GLYPH_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

/** Whether the card has the point of its door: "Con punto" / "Sin punto". */
export function PointTag({ hasPoint }: { hasPoint: boolean }) {
  const Icon = hasPoint ? MapPin : MapPinOff;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold',
        hasPoint ? 'bg-flame-soft text-flame-text' : 'bg-muted text-muted-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-3" strokeWidth={GLYPH_STROKE} />
      {hasPoint ? BOOK_COPY.withPoint : BOOK_COPY.withoutPoint}
    </span>
  );
}

/**
 * A card a year without orders (legal §3b): the row only carries this mark, in the tone of
 * "something to look at"; the sentence with the date is in the editor.
 */
export function ExpiredTag() {
  return (
    <StateChip state="paused" icon={CalendarX}>
      {BOOK_COPY.expiredTag}
    </StateChip>
  );
}
