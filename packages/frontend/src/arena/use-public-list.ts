import { useEffect, useRef, useState } from "react";

type Page<T> = { readonly items: readonly T[]; readonly nextCursor: string | null };

/**
 * A public list read page by page. It belongs to one `load`: when that changes the list starts
 * again, and a late reply for the earlier one is dropped.
 */
export function usePublicList<T>(
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>,
) {
  const [items, setItems] = useState<readonly T[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scope = useRef<AbortController | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    scope.current = abort;
    setItems(null);
    setNextCursor(null);
    setFailed(false);
    setLoadingMore(false);
    void load(undefined, abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
      },
      () => {
        if (!abort.signal.aborted) setFailed(true);
      },
    );
    return () => abort.abort();
  }, [load, attempt]);

  async function more() {
    const { signal } = scope.current ?? {};
    if (!signal || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await load(nextCursor, signal);
      if (signal.aborted) return;
      setItems((shown) => [...(shown ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  }

  return {
    items,
    failed,
    loadingMore,
    more: nextCursor ? () => void more() : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
