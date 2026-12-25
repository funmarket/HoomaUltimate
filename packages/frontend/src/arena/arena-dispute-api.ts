import type { ArenaDisputeList, ArenaDisputeResolution } from "@hooma/contracts/arena";
import { request, requestBlob, type HoomaTransport } from "../http";

const path = "/api/v1/admin/arena/disputes";

/** Disputed challenge results, for platform admins. */
export function createArenaDisputeApi(transport: HoomaTransport) {
  const one = (id: string) => `${path}/${encodeURIComponent(id)}`;
  return {
    list: () => request<ArenaDisputeList>(transport, path, { cache: "no-store" }),
    photo: (id: string, revision: number) =>
      requestBlob(transport, `${one(id)}/reports/${revision}/photo`, { cache: "no-store" }),
    resolve: (id: string, input: ArenaDisputeResolution) =>
      request<{ resolved: true }>(transport, `${one(id)}/resolve`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
  };
}
