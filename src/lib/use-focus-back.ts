import { type RefCallback, useCallback, useRef } from 'react';

/**
 * The control that opened a question (ui-system §8: the question takes its place) takes the focus
 * back when the question goes, instead of leaving it on the page. Put the ref on that control and
 * call `arm` right before closing the question: the control mounts again and is focused once.
 */
export function useFocusBack<T extends HTMLElement>(): [RefCallback<T>, () => void] {
  const isArmed = useRef(false);
  const ref = useCallback((node: T | null) => {
    if (!node || !isArmed.current) return;
    isArmed.current = false;
    node.focus();
  }, []);
  const arm = useCallback(() => {
    isArmed.current = true;
  }, []);
  return [ref, arm];
}
