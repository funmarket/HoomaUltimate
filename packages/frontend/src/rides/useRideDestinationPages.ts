import { useCallback, useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";

type Page<Row, Cursor> = { readonly items: readonly Row[]; readonly nextCursor: Cursor | null };
type PageResult<Row, Cursor> = Page<Row, Cursor> & {
  readonly loading: boolean;
  readonly error: string | null;
  readonly retryCursor: Cursor | null;
};

function initialPage<Row, Cursor>(): PageResult<Row, Cursor> {
  return { items: [], nextCursor: null, loading: true, error: null, retryCursor: null };
}

export function useDestinationPages<Row, Cursor>(
  load: (cursor: Cursor | null) => Promise<Page<Row, Cursor>>,
  keyFor: (row: Row) => string,
) {
  const { protectedError } = useHoomaFrontend();
  const requestId = useRef(0);
  const [page, setPage] = useState<PageResult<Row, Cursor>>(initialPage);
  const requestPage = useCallback(
    async (cursor: Cursor | null) => {
      const id = ++requestId.current;
      setPage((previous) =>
        cursor === null ? initialPage() : { ...previous, loading: true, error: null },
      );
      try {
        const result = await load(cursor);
        if (id !== requestId.current) return;
        setPage((previous) => {
          const items = new Map<string, Row>();
          for (const item of cursor === null ? [] : previous.items) items.set(keyFor(item), item);
          for (const item of result.items) items.set(keyFor(item), item);
          return {
            items: [...items.values()],
            nextCursor: result.nextCursor,
            loading: false,
            error: null,
            retryCursor: null,
          };
        });
      } catch (error) {
        if (id !== requestId.current) return;
        const message = protectedError(error, "This list couldn’t be loaded.");
        setPage((previous) => ({
          ...previous,
          loading: false,
          error: message,
          retryCursor: cursor,
        }));
      }
    },
    [keyFor, load, protectedError],
  );
  useEffect(() => {
    void requestPage(null);
    return () => {
      requestId.current++;
    };
  }, [requestPage]);
  function reset() {
    requestId.current++;
    setPage(initialPage());
  }
  return { ...page, requestPage, reset };
}
