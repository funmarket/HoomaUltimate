import type {
  ArenaOpenChallenge,
  ArenaOpenChallengeCreate,
} from "@hooma/contracts/arena-open";
import { request, type HoomaTransport } from "../http";

const path = "/api/v1/arena/open";

/** A member's challenges that look for an opponent. */
export function createArenaOpenApi(transport: HoomaTransport) {
  return {
    post: (input: ArenaOpenChallengeCreate) =>
      request<ArenaOpenChallenge>(transport, path, {
        method: "POST",
        body: JSON.stringify(input),
      }),
  };
}
