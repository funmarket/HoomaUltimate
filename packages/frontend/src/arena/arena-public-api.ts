import type {
  ArenaAthlete,
  ArenaAthletePage,
  ArenaPublicChallengePage,
  ArenaRankList,
  ArenaRanks,
  ArenaRuleSet,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { request, type HoomaTransport } from "../http";

/** What anyone may see of Arena, signed in or not. */
export function createArenaPublicApi(transport: HoomaTransport) {
  const read = <T>(
    list: string,
    choice: Record<string, string | null | undefined>,
    signal: AbortSignal,
  ) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(choice)) if (value) query.set(name, value);
    return request<T>(transport, `/api/public/v1/arena/${list}${query.size ? `?${query}` : ""}`, {
      signal,
      cache: "no-store",
    });
  };
  return {
    athletes: (
      choice: {
        readonly sport: AthletesSport | null;
        /** Part of a name. */
        readonly q: string;
        readonly cursor?: string | undefined;
      },
      signal: AbortSignal,
    ) => read<ArenaAthletePage>("athletes", choice, signal),
    /** One athlete's card, when they show one. */
    gladiator: (username: string, signal: AbortSignal) =>
      read<ArenaAthlete>(`gladiators/${encodeURIComponent(username)}`, {}, signal),
    ranks: (list: ArenaRankList, signal: AbortSignal) =>
      read<ArenaRanks>("ranks", { list }, signal),
    challenges: (
      choice: {
        readonly ruleSet: ArenaRuleSet | null;
        /** Agreed and still to come, or decided. */
        readonly state: "ACCEPTED" | "COMPLETED" | null;
        readonly cursor?: string | undefined;
      },
      signal: AbortSignal,
    ) => read<ArenaPublicChallengePage>("challenges", choice, signal),
  };
}
