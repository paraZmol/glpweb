import type { QuerySnapshot } from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';
import { answerReader } from './live-answers';

// PLAN 7.4: a notice may only compare what the server confirmed, so each answer says where it
// comes from, and the confirmation of a cached copy is never lost.

function snapshotOf(ids: string[], fromCache: boolean, changes = ids.length) {
  return {
    metadata: { fromCache, hasPendingWrites: false },
    docs: ids.map((id) => ({ data: () => id })),
    docChanges: () => Array.from({ length: changes }),
  } as unknown as QuerySnapshot<string>;
}

describe('answerReader', () => {
  it('reports the confirmation of a cached copy with the very same array', () => {
    const onAnswer = vi.fn();
    const read = answerReader<string>(onAnswer);

    read(snapshotOf(['a'], true));
    read(snapshotOf(['a'], false, 0));

    expect(onAnswer.mock.calls.map(([items, origin]) => [items, origin])).toEqual([
      [['a'], { isFromCache: true }],
      [['a'], { isFromCache: false }],
    ]);
    expect(onAnswer.mock.calls[1]?.[0]).toBe(onAnswer.mock.calls[0]?.[0]);
  });

  it('drops a change of metadata alone: the network going away or a repeated confirmation', () => {
    const onAnswer = vi.fn();
    const read = answerReader<string>(onAnswer);

    read(snapshotOf(['a'], false));
    read(snapshotOf(['a'], true, 0));
    read(snapshotOf(['a'], false, 0));

    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('reports an empty first answer', () => {
    const onAnswer = vi.fn();

    answerReader<string>(onAnswer)(snapshotOf([], false));

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith([], { isFromCache: false });
  });

  it('reports every change of the documents', () => {
    const onAnswer = vi.fn();
    const read = answerReader<string>(onAnswer);

    read(snapshotOf(['a'], false));
    read(snapshotOf(['b', 'a'], false, 1));

    expect(onAnswer).toHaveBeenLastCalledWith(['b', 'a'], { isFromCache: false });
  });
});
