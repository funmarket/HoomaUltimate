import { useEffect, useState } from "react";

/** Re-render an open Play surface at its next kickoff, without polling. */
export function usePlayKickoffClock(matches: readonly { startsAt: string | null }[]) {
  const [, setTick] = useState(0);
  const renderedAt = Date.now();
  useEffect(() => {
    if (!matches.length) return;
    const next = matches.reduce((soonest, { startsAt }) => {
      const at = startsAt ? Date.parse(startsAt) : NaN;
      return at > renderedAt ? Math.min(at, soonest) : soonest;
    }, Infinity);
    const refresh = () => setTick((current) => current + 1);
    const timer = Number.isFinite(next)
      ? window.setTimeout(refresh, Math.min(Math.max(0, next - Date.now()), 2_147_483_647))
      : null;
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [matches, renderedAt]);
  return renderedAt;
}
