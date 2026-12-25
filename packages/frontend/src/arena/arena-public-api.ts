import type { ArenaAthletePage } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { request, type HoomaTransport } from "../http";

/** What anyone may see of Arena, signed in or not. */
export function createArenaPublicApi(transport: HoomaTransport) {
  return {
    athletes: (
      { sport, cursor }: { readonly sport: AthletesSport | null; readonly cursor?: string },
      signal: AbortSignal,
    ) => {
      const query = new URLSearchParams({ ...(sport && { sport }), ...(cursor && { cursor }) });
      return request<ArenaAthletePage>(
        transport,
        `/api/public/v1/arena/athletes${query.size ? `?${query}` : ""}`,
        { signal, cache: "no-store" },
      );
    },
  };
}
