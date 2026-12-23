import { type ComponentType, lazy, useEffect, useRef, useState } from 'react';

/** What a part that did not download shows; `onRetry` downloads it again. */
export type DownloadFailedProps = { onRetry: () => void };

/**
 * `React.lazy` that can be tried again without reloading the page (field-tester, 2026-12-22).
 * `lazy` remembers a failed `import()` for good, so after a failure the next attempt uses a new
 * lazy component: when the part is shown again (mounted anew), when what it was given changes
 * (another "Buscar"), or when the fallback's `onRetry` is called. The failure is a missing file
 * on a bad connection, not a new version: no reload is offered.
 */
export function lazyWithRetry<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Failed: ComponentType<DownloadFailedProps>,
): ComponentType<P> {
  const listeners = new Set<() => void>();
  const retry = () => listeners.forEach((listener) => listener());
  let isStale = false;

  function FailedNow(props: P) {
    const firstProps = useRef(props);
    // Only a failure on screen makes the next attempt new: a component that suspends on its first
    // mount is mounted again when the lazy settles, and must find the same (failed) one.
    useEffect(() => {
      isStale = true;
    }, []);
    useEffect(() => {
      if (props !== firstProps.current) retry();
    }, [props]);
    return <Failed onRetry={retry} />;
  }
  const make = () => lazy(() => load().catch(() => ({ default: FailedNow })));
  let current = make();
  const fresh = () => {
    if (isStale) {
      isStale = false;
      current = make();
    }
    return current;
  };

  return function Retryable(props: P) {
    // Held per mount: a re-render while it loads or after it failed never starts another download.
    const [Current, setCurrent] = useState(fresh);
    useEffect(() => {
      const listener = () => setCurrent(fresh);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }, []);
    return <Current {...props} />;
  };
}
