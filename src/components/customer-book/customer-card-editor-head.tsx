import type { Ref } from 'react';
import { InlineAlert } from '@/components/common/inline-alert';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { formatPhone } from '@/domain/tenancy/contact-links';
import { BOOK_COPY } from '@/features/customers/book-messages';
import { formatDate } from '@/lib/format-date';

type CustomerCardEditorHeadProps = {
  /** The name of the card, or null for a card being created. */
  title: string;
  phone: string;
  canWrite: boolean;
  expiredSince: Date | null;
  headingRef: Ref<HTMLHeadingElement>;
};

/**
 * Who the card is, and what to keep in mind before touching it. On a phone the list (and its
 * header) is hidden while the editor is open, so "Solo para quien aceptó…" is said here too.
 */
export function CustomerCardEditorHead(props: CustomerCardEditorHeadProps) {
  const { title, phone, canWrite, expiredSince, headingRef } = props;
  return (
    <>
      <div className="min-w-0">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-extrabold wrap-anywhere outline-none"
        >
          {title}
        </h2>
        <p className="font-semibold tabular-nums">{formatPhone(phone)}</p>
        <p className="mt-1 text-sm text-muted-foreground lg:hidden">{BOOK_COPY.lead}</p>
      </div>
      {!canWrite && <InlineAlert tone="danger">{BOOK_COPY.readOnly}</InlineAlert>}
      {expiredSince && (
        <InlineAlert tone="warning">
          {BOOK_COPY.expired(formatDate(expiredSince, DEFAULT_TIMEZONE))}
        </InlineAlert>
      )}
    </>
  );
}
