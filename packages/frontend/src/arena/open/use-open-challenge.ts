import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArenaOpenChallengeView } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { createArenaOpenApi } from "../arena-open-api";

/** The one challenge in the address; a guest sees what anyone holding it may. */
export function useOpenChallenge(id: string, signedIn: boolean) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaOpenApi(transport), [transport]);
  const [post, setPost] = useState<ArenaOpenChallengeView | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const asked: Promise<ArenaOpenChallengeView> = signedIn
      ? api.get(id, abort.signal)
      : api
          .shown(id, abort.signal)
          .then((one) => ({ ...one, role: null, place: null, takers: [], challengeId: null }));
    void asked.then(
      (one) => {
        if (!abort.signal.aborted) setPost(one);
      },
      () => {
        if (!abort.signal.aborted) setMissing(true);
      },
    );
    return () => abort.abort();
  }, [api, id, signedIn]);
  return { post, missing, keep: useCallback(setPost, []) };
}
