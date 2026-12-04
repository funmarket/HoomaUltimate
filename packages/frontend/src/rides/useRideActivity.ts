import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import {
  loadRideActivity,
  mergeRideActivity,
  rideActivityKey,
  rideActivitySources,
  type RideActivityInput,
  type RideActivityPage,
  type RideActivitySource,
} from "./ride-activity-data";
import { nextRideDiscoveryRefreshDelay, startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { errorMessage } from "./ride-view-model";

type Operation = { mode: "initial" | "refresh" | "more"; pages: number };
type SourceState = {
  page?: RideActivityPage;
  depth: number;
  operation?: Operation;
  failure?: { message: string; operation: Operation };
};
type State = { key: string; sources: Record<RideActivitySource, SourceState> };

function initialState(key: string): State {
  return { key, sources: { product: { depth: 0 }, legacy: { depth: 0 } } };
}

export function useRideActivity({ side, limit, product }: RideActivityInput) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const key = rideActivityKey({ side, limit, ...(product ? { product } : {}) });
  const [state, setState] = useState(() => initialState(key));
  const [, tickExpiry] = useReducer((tick: number) => tick + 1, 0);
  const latest = useRef<State | null>(null);
  const enabled = useMemo(
    () => (product ? rideActivitySources.slice(0, 1) : rideActivitySources),
    [product],
  );

  const updateSource = useCallback((source: RideActivitySource, next: SourceState) => {
    if (!latest.current) return;
    latest.current = {
      ...latest.current,
      sources: { ...latest.current.sources, [source]: next },
    };
    setState(latest.current);
  }, []);

  const loadSource = useCallback(
    async (source: RideActivitySource, mode: Operation["mode"] | "retry"): Promise<void> => {
      if (latest.current?.key !== key) return;
      const retained = latest.current.sources[source];
      if (mode === "more" && (retained.operation || retained.failure || !retained.page?.nextCursor))
        return;
      if (mode === "refresh" && retained.operation?.mode === "refresh") return;

      let operation: Operation;
      if (mode === "retry") {
        if (retained.operation || !retained.failure) return;
        operation = { ...retained.failure.operation };
      } else {
        operation = {
          mode,
          pages:
            mode === "refresh"
              ? Math.max(1, retained.depth + Number(retained.operation?.mode === "more"))
              : 1,
        };
      }
      updateSource(source, { ...retained, operation });
      const isCurrent = () => latest.current?.sources[source].operation === operation;
      const append = operation.mode === "more";
      try {
        const input = { side, limit, ...(product ? { product } : {}) };
        let page = await loadRideActivity(
          api,
          input,
          source,
          append ? retained.page?.nextCursor : undefined,
        );
        if (!isCurrent()) return;
        let depth = 1;
        while (depth < operation.pages && page.nextCursor) {
          const next = await loadRideActivity(api, input, source, page.nextCursor);
          if (!isCurrent()) return;
          page = { items: mergeRideActivity(page.items, next.items), nextCursor: next.nextCursor };
          depth++;
        }
        updateSource(source, {
          page: {
            ...page,
            items: mergeRideActivity(append ? (retained.page?.items ?? []) : [], page.items),
          },
          depth: append ? retained.depth + 1 : depth,
        });
      } catch (reason) {
        if (!isCurrent()) return;
        updateSource(source, {
          depth: retained.depth,
          ...(retained.page ? { page: retained.page } : {}),
          failure: {
            message: errorMessage(reason, "Ride activity could not be loaded."),
            operation,
          },
        });
      }
    },
    [api, key, limit, product, side, updateSource],
  );

  const refresh = useCallback(() => {
    for (const source of enabled) void loadSource(source, "refresh");
  }, [enabled, loadSource]);

  useEffect(() => {
    latest.current = initialState(key);
    for (const source of enabled) void loadSource(source, "initial");
    const stop = startRideLifecycleRefresh(refresh);
    return () => {
      latest.current = null;
      stop();
    };
  }, [enabled, key, loadSource, refresh]);

  const current = state.key === key ? state : initialState(key);
  const sources = enabled.map((source) => ({ source, ...current.sources[source] }));
  const items = mergeRideActivity(
    [],
    sources.flatMap(({ page }) => page?.items ?? []),
  );
  const delay = nextRideDiscoveryRefreshDelay(items.map((item) => item.expires));
  useEffect(() => {
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      tickExpiry();
      refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [current.sources, delay, refresh]);

  const available = sources.some(({ page }) => page);
  const hasMore = sources.some(({ page, failure }) => !failure && page?.nextCursor);
  const canLoadMore = sources.some(
    ({ page, failure, operation }) => !failure && page?.nextCursor && !operation,
  );

  return {
    items,
    sources,
    initial: !available && sources.every(({ failure }) => !failure),
    settled: sources.every(({ page, failure, operation }) => (page || failure) && !operation),
    available,
    refreshing: sources.some(({ operation }) => operation?.mode === "refresh"),
    loadingMore: sources.some(({ operation }) => operation?.mode === "more"),
    hasMore,
    canLoadMore,
    refresh,
    retry: (source: RideActivitySource) => void loadSource(source, "retry"),
    more: () => {
      for (const source of enabled) void loadSource(source, "more");
    },
  };
}
