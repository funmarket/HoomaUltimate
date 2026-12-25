import type {
  ArenaChallenge,
  ArenaChallengeCounter,
  ArenaChallengeCreate,
  ArenaChallengePage,
  ArenaChallengeVisibility,
  ArenaRivalrySummary,
  ArenaResultProposalCreate,
  ArenaResultProposalRespond,
} from "@hooma/contracts/arena";
import { request, type HoomaTransport } from "../../http";

const path = "/api/v1/arena/challenges";

export function createArenaChallengeApi(transport: HoomaTransport) {
  return {
    list: (signal: AbortSignal, cursor?: string) =>
      request<ArenaChallengePage>(
        transport,
        `${path}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        { signal, cache: "no-store" },
      ),
    get: (id: string, signal: AbortSignal) =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}`, {
        signal,
        cache: "no-store",
      }),
    rivalry: (id: string, signal: AbortSignal) =>
      request<ArenaRivalrySummary>(transport, `${path}/${encodeURIComponent(id)}/rivalry`, {
        signal,
        cache: "no-store",
      }),
    create: (input: ArenaChallengeCreate) =>
      request<ArenaChallenge>(transport, path, { method: "POST", body: JSON.stringify(input) }),
    accept: (id: string, visibility: ArenaChallengeVisibility) =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}/accept`, {
        method: "POST",
        body: JSON.stringify({ visibility }),
      }),
    transition: (id: string, action: "decline" | "cancel" | "make-private") =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
      }),
    counter: (id: string, input: ArenaChallengeCounter) =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}/counter`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    submitResult: (id: string, input: ArenaResultProposalCreate) =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}/results`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    respondToResult: (id: string, input: ArenaResultProposalRespond) =>
      request<ArenaChallenge>(
        transport,
        `${path}/${encodeURIComponent(id)}/results/${input.revision}/respond`,
        { method: "POST", body: JSON.stringify({ action: input.action }) },
      ),
  };
}

export type ArenaChallengeApi = ReturnType<typeof createArenaChallengeApi>;
