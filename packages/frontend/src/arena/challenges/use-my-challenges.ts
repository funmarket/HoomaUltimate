import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { createArenaChallengeApi } from "./arena-challenge-api";

const newestFirst = (one: ArenaChallenge, other: ArenaChallenge) =>
  other.createdAt.localeCompare(one.createdAt) || other.id.localeCompare(one.id);
/** The list with these challenges in it, each once, as they are now. */
const withThese = (list: readonly ArenaChallenge[], fresh: readonly ArenaChallenge[]) =>
  [...list.filter((one) => !fresh.some(({ id }) => id === one.id)), ...fresh].sort(newestFirst);

/** The member's own challenges, read once for all of Battles. */
export function useMyChallenges(userId: string | null) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [items, setItems] = useState<readonly ArenaChallenge[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    const abort = new AbortController();
    setItems(null);
    setNextCursor(null);
    setError("");
    void api.list(abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        // One opened from a notice can be here before the list is.
        setItems((opened) => withThese(page.items, opened ?? []));
        setNextCursor(page.nextCursor);
      },
      (reason) => {
        if (!abort.signal.aborted)
          setError(protectedError(reason, "Unable to load your challenges"));
      },
    );
    return () => abort.abort();
  }, [api, protectedError, userId, attempt]);

  /** Shows a challenge as HOOMA just answered it. */
  const keep = useCallback(
    (challenge: ArenaChallenge) => setItems((list) => withThese(list ?? [], [challenge])),
    [],
  );

  async function more() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await api.list(new AbortController().signal, nextCursor);
      setItems((list) => withThese(list ?? [], page.items));
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load older challenges"));
    } finally {
      setLoadingMore(false);
    }
  }

  return {
    api,
    items,
    error,
    keep,
    loadingMore,
    more: nextCursor ? () => void more() : null,
    retry: () => setAttempt((value) => value + 1),
  };
}

export type MyChallengeList = ReturnType<typeof useMyChallenges>;
