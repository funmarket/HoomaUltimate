import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * A deploy replaces the hashed chunk files, so a tab still running the previous bundle asks for
 * a chunk that no longer exists (the static host answers with index.html). The import then
 * rejects and the lazy screen would stay broken until the person reloads by hand.
 *
 * `lazyWithReload` recovers from exactly that failure: it reloads the page once, which fetches
 * the current index and chunks. A second failure inside the window is surfaced to the caller's
 * error boundary instead of looping.
 */
const RELOAD_KEY = "hooma:stale-chunk-reload-at";
const RELOAD_WINDOW_MS = 30_000;

const STALE_CHUNK_MESSAGE =
  /dynamically imported module|importing a module script|Loading chunk|Loading CSS chunk|MIME type/i;

export function isStaleChunkError(error: unknown): boolean {
  return error instanceof Error && STALE_CHUNK_MESSAGE.test(error.message);
}

export type StaleChunkEnvironment = {
  readonly storage: Pick<Storage, "getItem" | "setItem">;
  readonly now: () => number;
  readonly reload: () => void;
};

/** Returns true when a reload was started; false when the error must surface instead. */
export function reloadOnceForStaleChunk(error: unknown, env: StaleChunkEnvironment): boolean {
  if (!isStaleChunkError(error)) return false;
  try {
    const last = Number(env.storage.getItem(RELOAD_KEY) ?? 0);
    if (env.now() - last < RELOAD_WINDOW_MS) return false;
    env.storage.setItem(RELOAD_KEY, String(env.now()));
  } catch {
    return false;
  }
  env.reload();
  return true;
}

const browserEnvironment = (): StaleChunkEnvironment => ({
  storage: window.sessionStorage,
  now: () => Date.now(),
  reload: () => window.location.reload(),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- same bound React.lazy uses
export function lazyWithReload<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() =>
    load().catch((error: unknown) => {
      let reloading = false;
      try {
        reloading = reloadOnceForStaleChunk(error, browserEnvironment());
      } catch {
        // No storage or window: surface the original error.
      }
      // While the page reloads, keep the Suspense fallback instead of flashing an error.
      if (reloading) return new Promise<never>(() => undefined);
      throw error;
    }),
  );
}
