import { useEffect } from "react";

/** Record foreground opens only. The API owns eligibility and deduplicates by account and UTC day. */
export function useActiveDay(
  userId: string | undefined,
  record: (signal: AbortSignal) => Promise<void>,
) {
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let pending = false;
    function foreground() {
      if (document.visibilityState !== "visible" || pending) return;
      pending = true;
      void record(controller.signal)
        .catch(() => undefined)
        .finally(() => {
          pending = false;
        });
    }
    foreground();
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("focus", foreground);
    window.addEventListener("pageshow", foreground);
    window.addEventListener("online", foreground);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("focus", foreground);
      window.removeEventListener("pageshow", foreground);
      window.removeEventListener("online", foreground);
    };
  }, [userId, record]);
}
