import type { ArenaChallenge, ArenaChallengeVisibility } from "@hooma/contracts/arena";
import type {
  ArenaOpenChallenge,
  ArenaOpenChallengeCreate,
  ArenaOpenChallengePage,
  ArenaOpenChallengeView,
  ArenaOwnOpenChallenges,
} from "@hooma/contracts/arena-open";
import { request, type HoomaTransport } from "../http";

const path = "/api/v1/arena/open";
const anyones = "/api/public/v1/arena/open";

/** Challenges that look for an opponent: what anyone sees, and what a member does with one. */
export function createArenaOpenApi(transport: HoomaTransport) {
  const at = (id: string, step = "") => `${path}/${encodeURIComponent(id)}${step}`;
  const send = <T>(address: string, method: string, body?: unknown) =>
    request<T>(transport, address, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const read = <T>(address: string, signal: AbortSignal) =>
    request<T>(transport, address, { signal, cache: "no-store" });
  return {
    post: (input: ArenaOpenChallengeCreate) => send<ArenaOpenChallenge>(path, "POST", input),
    list: (cursor: string | undefined, signal: AbortSignal) =>
      read<ArenaOpenChallengePage>(
        cursor ? `${anyones}?cursor=${encodeURIComponent(cursor)}` : anyones,
        signal,
      ),
    /** What anyone holding its address may see. */
    shown: (id: string, signal: AbortSignal) =>
      read<ArenaOpenChallenge>(`${anyones}/${encodeURIComponent(id)}`, signal),
    /** The same, with what it is to the member. */
    get: (id: string, signal: AbortSignal) => read<ArenaOpenChallengeView>(at(id), signal),
    own: (signal: AbortSignal) => read<ArenaOwnOpenChallenges>(path, signal),
    take: (id: string) => send<ArenaOpenChallengeView>(at(id, "/take"), "POST"),
    takeDown: (id: string) => send<unknown>(at(id), "DELETE"),
    choose: (id: string, username: string) =>
      send<ArenaChallenge>(at(id, "/choose"), "POST", { username }),
    accept: (id: string, visibility: ArenaChallengeVisibility) =>
      send<ArenaChallenge>(at(id, "/accept"), "POST", { visibility }),
    report: (id: string) => send<unknown>(at(id, "/report"), "POST"),
  };
}
