import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ArenaLiveList } from "@hooma/contracts/arena-live";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { agreedText } from "../challenges/arena-challenge-text";
import { VersusCard } from "../challenges/VersusCard";
import { createArenaLiveApi } from "./arena-live-api";

/** Who is live right now. Nothing at all is drawn when nobody is. */
export function LiveNow() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaLiveApi(transport), [transport]);
  const [items, setItems] = useState<ArenaLiveList["items"]>([]);
  const load = useCallback(
    (signal: AbortSignal) =>
      api.liveNow(signal).then(
        (found) => setItems(found.items),
        // The lists below still work, so a failed look shows nothing rather than an error.
        () => undefined,
      ),
    [api],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const shown = () => {
      if (document.visibilityState === "visible") void load(controller.signal);
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", shown);
    };
  }, [load]);

  if (!items.length) return null;
  return (
    <section className="arena-challenges" aria-labelledby="arena-live-now">
      <h2 id="arena-live-now">Live now</h2>
      <div className="arena-challenge-list">
        {items.map((one) => (
          <VersusCard
            key={one.id}
            agreed={agreedText(one)}
            status="Live"
            challenger={one.challenger}
            challenged={one.challenged}
          >
            <Link className="hooma-solid-action" to={arenaPath.live(one.id)}>
              {one.voting ? "Watch and vote" : "Watch"}
            </Link>
          </VersusCard>
        ))}
      </div>
    </section>
  );
}
