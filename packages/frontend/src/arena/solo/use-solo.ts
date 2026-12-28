import { useEffect, useMemo, useState } from "react";
import type { ArenaSoloLive } from "@hooma/contracts/arena-solo";
import { useHoomaFrontend } from "../../context";
import { createArenaSoloApi } from "./arena-solo-api";

export function useSoloApi() {
  const { transport } = useHoomaFrontend();
  return useMemo(() => createArenaSoloApi(transport), [transport]);
}

/** The member's own live right now; a guest has none and nothing is asked. */
export function useOwnSolo(userId: string | null): ArenaSoloLive | null {
  const api = useSoloApi();
  const [own, setOwn] = useState<ArenaSoloLive | null>(null);
  useEffect(() => {
    setOwn(null);
    if (!userId) return;
    const abort = new AbortController();
    void api.own(abort.signal).then(
      ({ live }) => {
        if (!abort.signal.aborted) setOwn(live ?? null);
      },
      // The list stands without it.
      () => undefined,
    );
    return () => abort.abort();
  }, [api, userId]);
  return own;
}
