const MAX_TIMEOUT_MS = 2_147_000_000;
const RIDE_REFRESH_INTERVAL_MS = 30_000;

export function startRideLifecycleRefresh(refresh: () => void | Promise<void>): () => void {
  let active = true;
  let inFlight = false;
  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void run(), RIDE_REFRESH_INTERVAL_MS);
  };
  const run = async () => {
    if (!active || inFlight) return;
    inFlight = true;
    try {
      await refresh();
    } finally {
      inFlight = false;
      if (active) schedule();
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") run();
  };
  schedule();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    active = false;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

export function nextRideDiscoveryRefreshDelay(
  timestamps: readonly string[],
  now = Date.now(),
): number | null {
  let earliest: number | null = null;
  for (const timestamp of timestamps) {
    const parsed = Date.parse(timestamp);
    if (!Number.isFinite(parsed)) continue;
    const delay = Math.max(1_000, parsed - now);
    if (earliest === null || delay < earliest) earliest = delay;
  }
  return earliest === null ? null : Math.min(earliest, MAX_TIMEOUT_MS);
}
