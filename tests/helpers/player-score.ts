import assert from "node:assert/strict";
import type { PrismaClient } from "@hooma/database";
import type { createContainer } from "../../apps/api/src/bootstrap/container.js";

/** Gives a player a public card, then reads the private Passport and that card and requires them to agree. */
export function playerScoreReader(
  db: PrismaClient,
  container: ReturnType<typeof createContainer>,
  origin: string,
) {
  return async (userId: string) => {
    const user = await db.user.update({
      where: { id: userId },
      data: { identities: { set: ["PLAYER"] } },
      select: { presentation: true, playerProfile: true },
    });
    const { username } =
      user.presentation ??
      (await db.userPresentation.create({
        data: { userId, username: `p_${userId.slice(-16)}`, displayName: "Player" },
      }));
    if (!user.playerProfile)
      await db.playerProfile.create({
        data: { userId, skillLevel: "MIXED", preferredPositions: [], overallRating: 77 },
      });
    const mine = await container.sportingRecords.playerMatchRecords(userId);
    const response = await fetch(`${origin}/api/public/v1/profiles/${username}`);
    assert.equal(response.status, 200);
    const card = await response.json();
    for (const secret of ["timeline", "events", "facts", "matchId"])
      assert.equal(secret in card, false);
    assert.deepEqual(
      [card.player.overallRating, card.scoreHasOutcomes, card.goalsScored ?? 0, card.cardTotals],
      [
        mine.hoomaScore,
        mine.scoreHasOutcomes,
        mine.goals,
        { yellowCards: mine.yellowCards, redCards: mine.redCards },
      ],
      "the public card and private Passport share one effective read",
    );
    return [mine.hoomaScore, mine.goals, mine.yellowCards, mine.redCards, mine.liveMatches];
  };
}
