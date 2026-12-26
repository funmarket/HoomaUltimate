import type { ArenaLiveChallenge, ArenaOwnStream } from "@hooma/contracts/arena-live";
import { request, type HoomaTransport } from "../../http";

const challenge = (id: string) => `/arena/challenges/${encodeURIComponent(id)}`;

export function createArenaLiveApi(transport: HoomaTransport) {
  const own = (id: string, init?: RequestInit, step = "") =>
    request<ArenaOwnStream>(transport, `/api/v1${challenge(id)}/stream${step}`, {
      ...init,
      cache: "no-store",
    });
  return {
    watch: (id: string, signal: AbortSignal) =>
      request<ArenaLiveChallenge>(transport, `/api/public/v1${challenge(id)}/live`, {
        signal,
        cache: "no-store",
      }),
    own: (id: string, signal: AbortSignal) => own(id, { signal }),
    save: (id: string, link: string) => own(id, { method: "PUT", body: JSON.stringify({ link }) }),
    goLive: (id: string) => own(id, { method: "POST" }, "/live"),
    remove: (id: string) => own(id, { method: "DELETE" }),
  };
}

export type ArenaLiveApi = ReturnType<typeof createArenaLiveApi>;
