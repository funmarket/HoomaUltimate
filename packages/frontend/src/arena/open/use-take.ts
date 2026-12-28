import { useMemo, useState } from "react";
import { arenaRules } from "@hooma/contracts/arena";
import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError } from "../../http";
import { createArenaOpenApi } from "../arena-open-api";
import { useJoinArena } from "../challenges/JoinArenaFix";

const JOIN_FIRST = ["ARENA_ENROLLMENT_REQUIRED", "ARENA_SPORT_MISSING"];

/** One answer to an open challenge, with "join Arena first" solved on the spot. */
export function useTake(post: ArenaOpenChallenge) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaOpenApi(transport), [transport]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { fix, setFix, join } = useJoinArena(setError);
  const { sport } = arenaRules(post.ruleSet);

  async function answer(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (reason) {
      if (reason instanceof HoomaApiError && JOIN_FIRST.includes(reason.code ?? "")) setFix("JOIN");
      setError(protectedError(reason, "Unable to answer this challenge"));
    } finally {
      setBusy(false);
    }
  }

  return {
    api,
    busy,
    error,
    answer,
    fix,
    join: () => void join(sport),
  };
}
