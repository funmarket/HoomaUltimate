import { ARENA_NO_SHOW_MS } from "@hooma/contracts/arena-live";
import { ARENA_SCORE_WITHIN_MS } from "@hooma/contracts/arena";
import type { PrismaClient } from "@hooma/database";

/**
 * Removes what never happened once its time has passed: an invitation or a post nobody agreed to,
 * an agreed challenge nobody sent a score for, and a live one neither athlete came to. One delete
 * each, so a row somebody changes meanwhile no longer matches and stays.
 */
export async function removeExpiredArenaChallenges(database: PrismaClient, now = new Date()) {
  const before = (ms: number) => ({ lte: new Date(now.getTime() - ms) });
  const challenges = await database.arenaChallenge.deleteMany({
    where: {
      OR: [
        { status: { in: ["PENDING", "DECLINED", "CANCELLED", "EXPIRED"] }, startsAt: before(0) },
        { status: "ACCEPTED", decidedBy: "ATHLETES", startsAt: before(ARENA_SCORE_WITHIN_MS) },
        {
          status: "ACCEPTED",
          decidedBy: "CROWD",
          voteClosesAt: null,
          startsAt: before(ARENA_NO_SHOW_MS),
          streams: { none: { liveAt: { not: null } } },
        },
      ],
    },
  });
  const posts = await database.arenaOpenChallenge.deleteMany({
    where: { challengeId: null, startsAt: before(0) },
  });
  return challenges.count + posts.count;
}
