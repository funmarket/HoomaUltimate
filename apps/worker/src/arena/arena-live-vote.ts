import { crowdVerdict } from "@hooma/contracts/arena-vote";
import type { PrismaClient } from "@hooma/database";
import { endDueArenaChallenges, noResult } from "./arena-due.js";

/** Counts live votes that have closed. The count is written once, and only then shown. */
export const settleClosedArenaVotes = (database: PrismaClient, now = new Date()) =>
  endDueArenaChallenges(
    database,
    now,
    { status: "ACCEPTED", voteSettledAt: null, voteClosesAt: { lte: now } },
    async (tx, { id, challengerUserId, challengedUserId }) => {
      const votesFor = (choiceUserId: string) =>
        tx.arenaChallengeVote.count({ where: { challengeId: id, choiceUserId } });
      const challengerVotes = await votesFor(challengerUserId);
      const challengedVotes = await votesFor(challengedUserId);
      const verdict = crowdVerdict(challengerVotes, challengedVotes);
      const count = { voteSettledAt: now, challengerVotes, challengedVotes };
      if (!verdict) return { ...noResult, data: { ...noResult.data, ...count } };
      return {
        type: "ARENA_RESULT_CONFIRMED",
        data: {
          ...count,
          status: "COMPLETED",
          resolution: "CROWD_VOTE",
          winnerUserId:
            verdict === "TIE"
              ? null
              : verdict === "CHALLENGER"
                ? challengerUserId
                : challengedUserId,
        },
      };
    },
  );
