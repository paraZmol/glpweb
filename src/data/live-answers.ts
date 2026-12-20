import type { QuerySnapshot } from 'firebase/firestore';
import type { AnswerOrigin } from '../lib/use-async-resource';

/** Receives each answer of a live query: its documents and where they come from. */
export type OnAnswer<T> = (items: T[], origin: AnswerOrigin) => void;

/**
 * Turns the snapshots of a live query into answers for the screens. The listener must ask for
 * metadata changes: the server confirming what the local cache already showed changes no
 * document, and that confirmation is an answer of its own (with the same array, so nothing is
 * drawn again for it). Any other change of metadata alone is dropped.
 */
export function answerReader<T>(onAnswer: OnAnswer<T>): (snapshot: QuerySnapshot<T>) => void {
  let last: { items: T[]; isFromCache: boolean } | null = null;
  return (snapshot) => {
    const isFromCache = snapshot.metadata.fromCache;
    const isSame = last !== null && snapshot.docChanges().length === 0;
    const isConfirmation = last?.isFromCache === true && !isFromCache;
    if (isSame && !isConfirmation) return;
    const items = last && isSame ? last.items : snapshot.docs.map((found) => found.data());
    last = { items, isFromCache };
    onAnswer(items, { isFromCache });
  };
}
