import type { DiscoveryNowResponse } from "@hooma/contracts/discovery";
import { request, type HoomaTransport } from "../http";

export function createDiscoveryApi(transport: HoomaTransport) {
  return {
    now: (limit = 30, signal?: AbortSignal, member = false) => {
      const params = new URLSearchParams({
        limit: String(limit),
        order: "soonest",
        layout: "sections",
      });
      return request<DiscoveryNowResponse>(
        transport,
        `/api/${member ? "v1" : "public/v1"}/discovery/now?${params}`,
        signal ? { signal } : undefined,
      );
    },
  };
}
