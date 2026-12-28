import type {
  ArenaChallenge,
  ArenaChallengeCounter,
  ArenaChallengeCreate,
  ArenaChallengePage,
  ArenaChallengeVisibility,
  ArenaRivalrySummary,
  ArenaResultAnswer,
  ArenaScores,
} from "@hooma/contracts/arena";
import { request, type HoomaTransport } from "../../http";

const path = "/api/v1/arena/challenges";

export function createArenaChallengeApi(transport: HoomaTransport) {
  const post = (id: string, step: string, body?: unknown) =>
    request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}/${step}`, {
      method: "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    list: (signal: AbortSignal, cursor?: string) =>
      request<ArenaChallengePage>(
        transport,
        `${path}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        { signal, cache: "no-store" },
      ),
    get: (id: string, signal?: AbortSignal) =>
      request<ArenaChallenge>(transport, `${path}/${encodeURIComponent(id)}`, {
        ...(signal ? { signal } : {}),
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
      post(id, "accept", { visibility }),
    transition: (id: string, action: "decline" | "cancel" | "make-private") => post(id, action),
    counter: (id: string, input: ArenaChallengeCounter) => post(id, "counter", input),
    /** A new time for an agreed challenge: one proposes, the other agrees or keeps the old one. */
    move: (id: string, startsAt: string) => post(id, "time", { startsAt }),
    acceptMove: (id: string, startsAt: string) => post(id, "time/accept", { startsAt }),
    refuseMove: (id: string) => post(id, "time/refuse"),
    /** One athlete writes both scores; the other says whether they are right. */
    report: (id: string, scores: ArenaScores) => post(id, "results", scores),
    answer: (id: string, answer: ArenaResultAnswer) => post(id, "results/answer", answer),
    /** Settling a score they do not agree on live, or leaving it without a result. */
    settle: (id: string, startsAt: string) => post(id, "settle", { startsAt }),
    acceptSettle: (id: string, startsAt: string) => post(id, "settle/accept", { startsAt }),
    leaveUnsettled: (id: string) => post(id, "settle/leave"),
  };
}

export type ArenaChallengeApi = ReturnType<typeof createArenaChallengeApi>;
