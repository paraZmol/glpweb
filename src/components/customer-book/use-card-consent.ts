import { useRef, useState } from 'react';
import { PHONE_BOOK_COPY } from '@/features/customers/book-messages';

/**
 * The box of a card created in the book (legal §3b): the card records `consentBy`/`consentAt`, so
 * it is only saved once the office ticks that the person said yes after hearing the script.
 */
export function useCardConsent() {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const boxRef = useRef<HTMLInputElement>(null);
  /** True while unticked: says what is missing and takes the focus to the box. */
  const isMissing = () => {
    if (checked) return false;
    setError(PHONE_BOOK_COPY.saveHint);
    boxRef.current?.focus();
    return true;
  };
  const onChange = (isChecked: boolean) => {
    setChecked(isChecked);
    setError(undefined);
  };
  return { checked, error, boxRef, onChange, isMissing };
}
