import { useEffect, useRef, useState } from "react";
import {
  keepUnexpiredRideDiscoveryItems,
  loadRideDiscoveryPages,
  startRideDiscoveryRefresh,
} from "./ride-discovery-refresh";
import { errorMessage } from "./ride-view-model";

type Page<T> = { readonly items: readonly T[]; readonly nextCursor: string | null };

export function useRideDiscoveryList<T extends { readonly id: string }>(
  readPage: (cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>,
  cutoffOf: (item: T) => string,
  label: "offers" | "requests",
) {
  const [items, setItems] = useState<readonly T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const loadMore = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let rows: readonly T[] = [];
    let nextCursor: string | null = null;
    let depth = 1;
    let initial: AbortController | undefined;
    let pagination: AbortController | undefined;
    let pendingDepth = false;
    let refreshing = false;
    setItems([]);
    setCursor(null);
    setLoading(true);
    setLoadingMore(false);
    setRefreshing(false);
    setError("");

    function accept(page: Page<T>) {
      rows = keepUnexpiredRideDiscoveryItems(page.items, cutoffOf);
      nextCursor = page.nextCursor;
      setItems(rows);
      setCursor(nextCursor);
      setError("");
      refresh.updateCutoffs(rows.map(cutoffOf));
    }

    const refresh = startRideDiscoveryRefresh(
      async (signal) => {
        const unexpired = keepUnexpiredRideDiscoveryItems(rows, cutoffOf);
        if (unexpired !== rows) {
          rows = unexpired;
          setItems(rows);
          refresh.updateCutoffs(rows.map(cutoffOf));
        }
        initial?.abort();
        initial = undefined;
        pagination?.abort();
        pagination = undefined;
        setLoadingMore(false);
        refreshing = true;
        setRefreshing(true);
        const requestedDepth = depth + (pendingDepth ? 1 : 0);
        try {
          const page = await loadRideDiscoveryPages((cursor) => {
            signal.throwIfAborted();
            return readPage(cursor, signal);
          }, requestedDepth);
          if (signal.aborted) return;
          depth = requestedDepth;
          accept(page);
        } catch (reason) {
          if (!signal.aborted)
            setError(errorMessage(reason, `Ride ${label} could not be refreshed`));
        } finally {
          if (!signal.aborted) {
            pendingDepth = false;
            refreshing = false;
            setRefreshing(false);
            setLoading(false);
          }
        }
      },
      () => {
        initial?.abort();
        initial = undefined;
        pagination?.abort();
        pagination = undefined;
        refreshing = false;
        setRefreshing(false);
        setLoadingMore(false);
      },
      () => initial !== undefined || pagination !== undefined,
    );

    if (document.visibilityState !== "hidden") {
      initial = new AbortController();
      const { signal } = initial;
      void readPage(undefined, signal)
        .then((page) => {
          if (!signal.aborted) accept(page);
        })
        .catch((reason) => {
          if (!signal.aborted) setError(errorMessage(reason, `Ride ${label} could not be loaded`));
        })
        .finally(() => {
          initial = undefined;
          if (!signal.aborted) {
            setLoading(false);
            refresh.reschedule();
          }
        });
      refresh.reschedule();
    }

    loadMore.current = async () => {
      if (!nextCursor || pagination || refreshing || document.visibilityState === "hidden") return;
      const operation = new AbortController();
      pagination = operation;
      refresh.reschedule();
      pendingDepth = true;
      setLoadingMore(true);
      try {
        const page = await readPage(nextCursor, operation.signal);
        if (operation.signal.aborted) return;
        const ids = new Set(rows.map((item) => item.id));
        accept({
          items: [...rows, ...page.items.filter((item) => !ids.has(item.id))],
          nextCursor: page.nextCursor,
        });
        depth++;
      } catch (reason) {
        if (!operation.signal.aborted)
          setError(errorMessage(reason, `More Ride ${label} could not be loaded`));
      } finally {
        if (pagination === operation) {
          pagination = undefined;
          pendingDepth = false;
          setLoadingMore(false);
          refresh.reschedule();
        }
      }
    };

    return () => {
      initial?.abort();
      pagination?.abort();
      refresh.dispose();
    };
  }, [cutoffOf, label, readPage]);

  return {
    items,
    cursor,
    loading,
    loadingMore,
    refreshing,
    error,
    loadMore: () => loadMore.current(),
  };
}
