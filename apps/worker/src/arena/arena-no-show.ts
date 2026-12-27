import { ARENA_NO_SHOW_MS } from "@hooma/contracts/arena-live";
import type { PrismaClient } from "@hooma/database";
import { endDueArenaChallenges, noResult } from "./arena-due.js";

/** Whoever is not live half an hour after the start loses; when neither is, nobody does. */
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
    },
    (_tx, { streams }) => {
      const there = streams.find(({ liveAt }) => liveAt);
      if (!there) return noResult;
      return {
        type: "ARENA_RESULT_CONFIRMED",
        data: { status: "COMPLETED", resolution: "NO_SHOW", winnerUserId: there.userId },
      };
    },
  );
