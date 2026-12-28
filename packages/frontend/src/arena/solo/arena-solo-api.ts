import type {
  ArenaOwnSoloLive,
  ArenaSoloLive,
  ArenaSoloLiveCreate,
  ArenaSoloLiveList,
} from "@hooma/contracts/arena-solo";
import { request, type HoomaTransport } from "../../http";

const own = "/api/v1/arena/solo";
const shown = "/api/public/v1/arena/solo";

export function createArenaSoloApi(transport: HoomaTransport) {
  const send = <T>(path: string, method: string, body?: unknown) =>
    request<T>(transport, path, {
      method,
      cache: "no-store",
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const at = (id: string, step: string) => `${own}/${encodeURIComponent(id)}/${step}`;
  return {
    list: (signal: AbortSignal) =>
      request<ArenaSoloLiveList>(transport, shown, { signal, cache: "no-store" }),
    shown: (id: string, signal: AbortSignal) =>
      request<ArenaSoloLive>(transport, `${shown}/${encodeURIComponent(id)}`, {
        signal,
        cache: "no-store",
      }),
    own: (signal: AbortSignal) =>
      request<ArenaOwnSoloLive>(transport, own, { signal, cache: "no-store" }),
    start: (input: ArenaSoloLiveCreate) => send<ArenaSoloLive>(own, "POST", input),
    finish: (id: string) => send<{ live: false }>(at(id, "finish"), "POST"),
    stepIn: (id: string) => send<ArenaSoloLive>(at(id, "circle"), "PUT"),
    stepOut: (id: string) => send<ArenaSoloLive>(at(id, "circle"), "DELETE"),
    report: (id: string) => send<{ reported: true }>(at(id, "report"), "POST"),
  };
}
