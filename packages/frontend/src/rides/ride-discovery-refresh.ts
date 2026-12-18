const MAX_TIMEOUT_MS = 2_147_000_000;
const RIDE_REFRESH_INTERVAL_MS = 30_000;

function isDocumentHidden() {
  return document.visibilityState === "hidden";
}

export type RideOperationIdentity = {
  readonly resourceId: string;
  readonly generation: number;
};

export function isCurrentRideOperation(
  operation: RideOperationIdentity,
  current: RideOperationIdentity,
): boolean {
  return operation.resourceId === current.resourceId && operation.generation === current.generation;
}

export function isCurrentRideDraftVersion(
  submittedVersion: number,
  currentVersion: number,
): boolean {
  return submittedVersion === currentVersion;
}

export function startRideLifecycleRefresh(refresh: () => void | Promise<void>): () => void {
  let active = true;
  let inFlight = false;
  let timer = 0;
  let refreshWhenReady = false;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = 0;
    if (!active || isDocumentHidden() || inFlight) return;
    timer = window.setTimeout(() => void run(), RIDE_REFRESH_INTERVAL_MS);
  };
  const run = async () => {
    if (!active || isDocumentHidden()) return;
    if (inFlight) {
      refreshWhenReady = true;
      return;
    }
    window.clearTimeout(timer);
    timer = 0;
    inFlight = true;
    try {
      await refresh();
    } finally {
      inFlight = false;
      if (active && !isDocumentHidden()) {
        if (refreshWhenReady) {
          refreshWhenReady = false;
          void run();
        } else {
          schedule();
        }
      }
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      void run();
    } else {
      refreshWhenReady = false;
      window.clearTimeout(timer);
      timer = 0;
    }
  };
  if (document.visibilityState !== "hidden") schedule();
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

export async function loadRideDiscoveryPages<T extends { readonly id: string }>(
  loadPage: (
    cursor?: string,
  ) => Promise<{ readonly items: readonly T[]; readonly nextCursor: string | null }>,
  pageDepth: number,
): Promise<{ readonly items: T[]; readonly nextCursor: string | null }> {
  const items: T[] = [];
  const ids = new Set<string>();
  let cursor: string | undefined;
  let nextCursor: string | null = null;
  for (let pageIndex = 0; pageIndex < Math.max(1, pageDepth); pageIndex++) {
    const page = await loadPage(cursor);
    for (const item of page.items) {
      if (ids.has(item.id)) continue;
      ids.add(item.id);
      items.push(item);
    }
    nextCursor = page.nextCursor;
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  return { items, nextCursor };
}

/** One foreground timer for polling and lifecycle cutoffs on each discovery surface. */
export function startRideDiscoveryRefresh(
  refresh: (signal: AbortSignal) => Promise<void>,
  onHidden: () => void,
  isBusy?: () => boolean,
) {
  let active = true;
  let timer: number | undefined;
  let request: AbortController | undefined;
  let lastStarted = -Infinity;
  let pollAt = Date.now() + RIDE_REFRESH_INTERVAL_MS;
  let timestamps: readonly string[] = [];

  function schedule() {
    window.clearTimeout(timer);
    if (!active || document.visibilityState === "hidden" || request || isBusy?.()) return;
    const now = Date.now();
    const cutoff = nextRideDiscoveryRefreshDelay(
      timestamps.filter((value) => Date.parse(value) > lastStarted),
      now,
    );
    timer = window.setTimeout(
      () => {
        if (!isBusy?.()) void run();
      },
      Math.min(Math.max(0, pollAt - now), cutoff ?? Infinity),
    );
  }

  async function run() {
    if (!active || document.visibilityState === "hidden" || request) return;
    window.clearTimeout(timer);
    const current = new AbortController();
    request = current;
    lastStarted = Date.now();
    try {
      await refresh(current.signal);
    } finally {
      if (request === current) {
        request = undefined;
        pollAt = Date.now() + RIDE_REFRESH_INTERVAL_MS;
        schedule();
      }
    }
  }

  function visibilityChanged() {
    if (document.visibilityState !== "hidden") {
      void run();
    } else {
      window.clearTimeout(timer);
      request?.abort();
      request = undefined;
      onHidden();
    }
  }

  document.addEventListener("visibilitychange", visibilityChanged);
  schedule();
  return {
    updateCutoffs(next: readonly string[]) {
      timestamps = next;
      schedule();
    },
    reschedule: schedule,
    dispose() {
      active = false;
      window.clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
    },
  };
}
