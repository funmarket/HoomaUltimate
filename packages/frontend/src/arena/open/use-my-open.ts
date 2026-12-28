import { useEffect, useMemo, useState } from "react";
import type { ArenaOwnOpenChallenges } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { createArenaOpenApi } from "../arena-open-api";
import type { MyChallengeList } from "../challenges/use-my-challenges";

const NONE: ArenaOwnOpenChallenges = { posted: [], takenIds: [] };

/** What the member posted and what they asked for, read once for all of Battles. */
export function useMyOpen(userId: string | null) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaOpenApi(transport), [transport]);
  const [own, setOwn] = useState(NONE);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setOwn(NONE);
    setError("");
    if (!userId) return;
    const abort = new AbortController();
    void api.own(abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) setOwn(found);
      },
      (reason) => {
        if (!abort.signal.aborted)
          setError(protectedError(reason, "Unable to load your open challenges"));
      },
    );
    return () => abort.abort();
  }, [api, protectedError, userId, attempt]);
  return { ...own, error, retry: () => setAttempt((value) => value + 1) };
}

export type BattlesContext = MyChallengeList & {
  readonly open: ReturnType<typeof useMyOpen>;
};
