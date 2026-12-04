import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import {
  loadRideActivity,
  mergeRideActivity,
  rideActivityKey,
  type RideActivityInput,
  type RideActivityPage,
} from "./ride-activity-data";
import { nextRideDiscoveryRefreshDelay, startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { errorMessage } from "./ride-view-model";

type State = {
  key: string;
  page: RideActivityPage | null;
  busy: "initial" | "refresh" | "more" | null;
  error: string;
};

export function useRideActivity({ side, limit, product }: RideActivityInput) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const key = rideActivityKey({ side, limit, ...(product ? { product } : {}) });
  const [state, setState] = useState<State>({ key, page: null, busy: "initial", error: "" });
  const generation = useRef(0);
  const latest = useRef<RideActivityPage | null>(null);
  const depth = useRef(1);
  const pending = useRef<State["busy"]>(null);

  const load = useCallback(
    async (mode: Exclude<State["busy"], null>) => {
      if (mode === "more" && (!latest.current || pending.current)) return;
      if (mode === "refresh" && pending.current === "refresh") return;
      const token = ++generation.current;
      const retained = latest.current;
      const pages = mode === "refresh" ? depth.current + Number(pending.current === "more") : 1;
      pending.current = mode;
      setState({ key, page: retained, busy: mode, error: "" });
      try {
        const input = { side, limit, ...(product ? { product } : {}) };
        let page = await loadRideActivity(
          api,
          input,
          mode === "more" ? retained?.cursor : undefined,
        );
        if (token !== generation.current) return;
        let traversed = 1;
        while (traversed < pages && (page.cursor.legacy || page.cursor.product)) {
          const next = await loadRideActivity(api, input, page.cursor);
          if (token !== generation.current) return;
          page = { items: mergeRideActivity(page.items, next.items), cursor: next.cursor };
          traversed++;
        }
        page = {
          ...page,
          items: mergeRideActivity(mode === "more" ? (retained?.items ?? []) : [], page.items),
        };
        latest.current = page;
        depth.current = mode === "more" ? depth.current + 1 : traversed;
        setState({ key, page, busy: null, error: "" });
      } catch (reason) {
        if (token !== generation.current) return;
        const page = retained
          ? { ...retained, items: mergeRideActivity([], retained.items) }
          : null;
        latest.current = page;
        setState({
          key,
          page,
          busy: null,
          error: errorMessage(reason, "Ride activity could not be loaded."),
        });
      } finally {
        if (token === generation.current) pending.current = null;
      }
    },
    [api, key, limit, product, side],
  );

  useEffect(() => {
    latest.current = null;
    depth.current = 1;
    pending.current = null;
    void load("initial");
    const stop = startRideLifecycleRefresh(() => load("refresh"));
    return () => {
      generation.current++;
      pending.current = null;
      stop();
    };
  }, [load]);

  const current = state.key === key ? state : { key, page: null, busy: "initial", error: "" };
  useEffect(() => {
    const delay = nextRideDiscoveryRefreshDelay(
      current.page?.items.map((item) => item.expires) ?? [],
    );
    if (delay === null) return;
    const timer = window.setTimeout(() => void load("refresh"), delay);
    return () => window.clearTimeout(timer);
  }, [current.page, load]);

  return {
    ...current,
    retry: () => void load("refresh"),
    more: () => void load("more"),
    hasMore: Boolean(current.page?.cursor.product || current.page?.cursor.legacy),
  };
}
