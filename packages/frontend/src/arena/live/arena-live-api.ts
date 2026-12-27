import type {
  ArenaLiveChallenge,
  ArenaLiveList,
  ArenaOwnStream,
} from "@hooma/contracts/arena-live";
import type { ArenaOwnVote, ArenaSide } from "@hooma/contracts/arena-vote";
import { request, type HoomaTransport } from "../../http";

const challenge = (id: string) => `/arena/challenges/${encodeURIComponent(id)}`;

export function createArenaLiveApi(transport: HoomaTransport) {
  const own = (id: string, init?: RequestInit, step = "") =>
    request<ArenaOwnStream>(transport, `/api/v1${challenge(id)}/stream${step}`, {
      ...init,
      cache: "no-store",
    });
  const ownVote = (id: string, init: RequestInit) =>
    request<ArenaOwnVote>(transport, `/api/v1${challenge(id)}/vote`, {
      ...init,
      cache: "no-store",
    });
  return {
    liveNow: (signal: AbortSignal) =>
      request<ArenaLiveList>(transport, "/api/public/v1/arena/live", { signal, cache: "no-store" }),
    ownVote: (id: string, signal: AbortSignal) => ownVote(id, { signal }),
    vote: (id: string, choice: ArenaSide) =>
      ownVote(id, { method: "PUT", body: JSON.stringify({ choice }) }),
    report: (id: string, role: ArenaSide) =>
      request<{ reported: true }>(transport, `/api/v1${challenge(id)}/stream/report`, {
        method: "POST",
        body: JSON.stringify({ role }),
      }),
    finish: (id: string) => own(id, { method: "POST" }, "/finished"),
    watch: (id: string, signal: AbortSignal) =>
      request<ArenaLiveChallenge>(transport, `/api/public/v1${challenge(id)}/live`, {
        signal,
        cache: "no-store",
      }),
    save: (id: string, link: string) => own(id, { method: "PUT", body: JSON.stringify({ link }) }),
    goLive: (id: string) => own(id, { method: "POST" }, "/live"),
  };
}

export type ArenaLiveApi = ReturnType<typeof createArenaLiveApi>;
