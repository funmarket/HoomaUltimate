import { useEffect, useState } from "react";
import {
  keepUnexpiredRideDiscoveryItems,
  startRideDiscoveryRefresh,
} from "../ride-discovery-refresh";

/**
 * The next public Ride of one home list, kept fresh while the page is visible. `readPage` and
 * `cutoffOf` must be stable; the read starts again only when they change.
 */
export function useNextRide<T>(
  readPage: (signal: AbortSignal) => Promise<{ readonly items: readonly T[] }>,
  cutoffOf: (item: T) => string,
) {
  const [items, setItems] = useState<readonly T[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const initial = new AbortController();
    let initialPending = false;
    setItems([]);
    setLoading(true);
    setFailed(false);

    async function load(signal: AbortSignal) {
      try {
        const page = await readPage(signal);
        if (signal.aborted) return;
        const live = keepUnexpiredRideDiscoveryItems(page.items, cutoffOf, Date.now());
        setItems(live);
        setFailed(false);
        refresh.updateCutoffs(live.map(cutoffOf));
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    const refresh = startRideDiscoveryRefresh(
      (signal) => {
        const now = Date.now();
        setItems((current) => keepUnexpiredRideDiscoveryItems(current, cutoffOf, now));
        initial.abort();
        initialPending = false;
        return load(signal);
      },
      () => {
        initial.abort();
        initialPending = false;
      },
      () => initialPending,
    );
    if (document.visibilityState !== "hidden") {
      initialPending = true;
      refresh.reschedule();
      void load(initial.signal).finally(() => {
        initialPending = false;
        refresh.reschedule();
      });
    }
    return () => {
      initial.abort();
      refresh.dispose();
    };
  }, [cutoffOf, readPage]);

  return { next: items[0], loading, failed };
}
