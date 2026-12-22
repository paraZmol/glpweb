import { useState } from 'react';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';

/**
 * The box of a card created in the book (legal §3b): the card records `consentBy`/`consentAt`, so
 * it is only saved once the office ticks that the person said yes after hearing the script.
 */
export function useCardConsent() {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | undefined>();
  /**
   * True while unticked, and says what is missing under the box. The editor moves the focus: to
   * the box, or to a field above it that is also missing.
   */
  const isMissing = () => {
    if (checked) return false;
    setError(PHONE_BOOK_COPY.saveHint);
    return true;
  };
  const onChange = (isChecked: boolean) => {
    setChecked(isChecked);
    setError(undefined);
  };
  return { checked, error, onChange, isMissing };
}
