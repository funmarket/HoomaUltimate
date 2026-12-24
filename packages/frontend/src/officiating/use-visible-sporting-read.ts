import { useEffect, useState } from "react";
import { useIdentityScope } from "../identity-scope";

/**
 * Refresh only the mounted, visible sporting surface. One request may be active at a time.
 * `openToGuests` is for a read that signed-out visitors may also make; every other read waits for an account.
 */
export function useVisibleSportingRead<T>(
  load: ((signal: AbortSignal) => Promise<T>) | null,
  shouldContinue: (state: T) => boolean,
  refreshKey?: number | string,
  openToGuests = false,
): T | null {
  const account = useIdentityScope();
  const [snapshot, setSnapshot] = useState<{
    load: typeof load;
    account: typeof account;
    value: T;
  } | null>(null);
  useEffect(() => {
    if (!load || (account === null && !openToGuests)) return;
    const controller = new AbortController();
    let pending = false;
    let continueReading = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (
        controller.signal.aborted ||
        pending ||
        !continueReading ||
        document.visibilityState === "hidden"
      )
        return;
      pending = true;
      clearTimeout(retryTimer);
      try {
        const value = await load(controller.signal);
        if (!controller.signal.aborted) {
          setSnapshot({ load, account, value });
          continueReading = shouldContinue(value);
        }
      } catch {
        // A subsequent visibility change can retry a temporarily unavailable read.
        continueReading = false;
      } finally {
        pending = false;
        if (!controller.signal.aborted && continueReading)
          retryTimer = setTimeout(() => void read(), 15_000);
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== "hidden") {
        continueReading = true;
        void read();
      }
    };
    void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [account, load, shouldContinue, refreshKey, openToGuests]);
  return snapshot?.load === load && snapshot.account === account ? snapshot.value : null;
}
