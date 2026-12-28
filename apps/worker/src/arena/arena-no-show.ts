import { ARENA_NO_SHOW_MS } from "@hooma/contracts/arena-live";
import type { PrismaClient } from "@hooma/database";
import { endDueArenaChallenges } from "./arena-due.js";

/** Whoever is not live half an hour after the start loses to the athlete who is. */
export const settleArenaNoShows = (database: PrismaClient, now = new Date()) =>
  endDueArenaChallenges(
    database,
    now,
    {
      status: "ACCEPTED",
      decidedBy: "CROWD",
      // Both live means a vote, which has its own end.
      voteClosesAt: null,
      startsAt: { lt: new Date(now.getTime() - ARENA_NO_SHOW_MS) },
      streams: { some: { liveAt: { not: null } } },
    },
    (_tx, { streams }) => {
      const there = streams.find(({ liveAt }) => liveAt)!;
      return {
        type: "ARENA_RESULT_CONFIRMED",
        data: { status: "COMPLETED", resolution: "NO_SHOW", winnerUserId: there.userId },
      };
    },
  );
