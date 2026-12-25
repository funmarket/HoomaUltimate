import type {
  ArenaChallenge,
  ArenaChallengeCounter,
  ArenaChallengeCreate,
  ArenaChallengePage,
  ArenaChallengeVisibility,
  ArenaRivalrySummary,
  ArenaResultProposalCreate,
} from "@hooma/contracts/arena";
import { request, requestBinary, type HoomaTransport } from "../../http";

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
    /** The scores travel as headers, the photo that shows them as the body. */
    submitResult: (id: string, scores: ArenaResultProposalCreate, photo: File) =>
      requestBinary<ArenaChallenge>(
        transport,
        `${path}/${encodeURIComponent(id)}/results`,
        photo,
        photo.type,
        {
          method: "POST",
          headers: {
            "x-hooma-challenger-score": String(scores.challengerScore),
            "x-hooma-challenged-score": String(scores.challengedScore),
          },
        },
      ),
  };
}

export type ArenaChallengeApi = ReturnType<typeof createArenaChallengeApi>;
