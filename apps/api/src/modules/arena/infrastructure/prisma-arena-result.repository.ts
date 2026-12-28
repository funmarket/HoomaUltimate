import { arenaCompare } from "@hooma/contracts/arena";
import type { Prisma, PrismaClient } from "@hooma/database";
import type { ArenaResultRepository } from "../application/arena-result.repository.js";
import { changeAgreedChallenge, notify } from "./arena-challenge-writes.js";

/** How long a score, or a proposal to settle it live, waits for the other athlete. */
const SILENCE_MS = 24 * 60 * 60 * 1000;
const silenceAfter = (now: Date) => new Date(now.getTime() + SILENCE_MS);

const over = (now: Date) => ({
  status: "COMPLETED" as const,
  resolvedAt: now,
  resultDueAt: null,
  settleAt: null,
  settleByUserId: null,
});
const noResult = (now: Date) => ({ ...over(now), resolution: "NO_RESULT" as const });

/** Agreed, with no score yet and neither athlete live: the time can still move. */
async function notStarted(
  tx: Prisma.TransactionClient,
  { id, status, voteClosesAt }: { id: string; status: string; voteClosesAt: Date | null },
) {
  if (status !== "ACCEPTED" || voteClosesAt) return false;
  return !(await tx.arenaChallengeStream.count({
    where: { challengeId: id, liveAt: { not: null } },
  }));
}

type Input<K extends keyof ArenaResultRepository> = Parameters<ArenaResultRepository[K]>[0];

export class PrismaArenaResultRepository implements ArenaResultRepository {
  constructor(private readonly database: PrismaClient) {}

  report(input: Input<"report">) {
    const { challengeId, actorUserId, scores, now } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      const waiting = challenge.resultProposals.find(
        ({ status }) => status === "PENDING_CONFIRMATION",
      );
      const mayWrite =
        challenge.decidedBy === "ATHLETES" &&
        challenge.startsAt <= now &&
        (challenge.status === "ACCEPTED" ||
          (challenge.status === "RESULT_PENDING" && waiting?.submittedByUserId === actorUserId));
      if (!mayWrite) return false;
      if (waiting) {
        await tx.arenaChallengeResultProposal.update({
          where: { id: waiting.id },
          data: { status: "SUPERSEDED" },
        });
      }
      await tx.arenaChallengeResultProposal.create({
        data: {
          ...scores,
          challengeId,
          submittedByUserId: actorUserId,
          revision: (challenge.resultProposals[0]?.revision ?? 0) + 1,
        },
      });
      return this.change(tx, input, opponentUserId, "ARENA_RESULT_PROPOSED", {
        status: "RESULT_PENDING",
        settleAt: null,
        settleByUserId: null,
        // A correction does not restart the other athlete's time.
        resultDueAt: challenge.resultDueAt ?? silenceAfter(now),
      });
    });
  }

  answer(input: Input<"answer">) {
    const { actorUserId, revision, correct, mayGoLive, now } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      const score = challenge.resultProposals.find(
        ({ status }) => status === "PENDING_CONFIRMATION",
      );
      if (
        challenge.status !== "RESULT_PENDING" ||
        score?.revision !== revision ||
        score.submittedByUserId === actorUserId
      ) {
        return false;
      }
      await tx.arenaChallengeResultProposal.update({
        where: { id: score.id },
        data: {
          status: correct ? "CONFIRMED" : "DISPUTED",
          respondedByUserId: actorUserId,
          respondedAt: now,
        },
      });
      if (!correct) {
        return mayGoLive
          ? this.change(tx, input, opponentUserId, "ARENA_RESULT_DISPUTED", {
              status: "DISPUTED",
              resultDueAt: silenceAfter(now),
            })
          : this.change(tx, input, opponentUserId, "ARENA_NO_RESULT", noResult(now));
      }
      const lead = arenaCompare(challenge.ruleSet, score.challengerScore, score.challengedScore);
      return this.change(tx, input, opponentUserId, "ARENA_RESULT_CONFIRMED", {
        ...over(now),
        resolution: "MATCHED_REPORTS",
        winnerUserId:
          lead === 0 ? null : lead > 0 ? challenge.challengerUserId : challenge.challengedUserId,
      });
    });
  }

  proposeTime(input: Input<"proposeTime">) {
    const { actorUserId, startsAt } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      if (!(await notStarted(tx, challenge))) return false;
      return this.change(tx, input, opponentUserId, "ARENA_TIME_PROPOSED", {
        settleAt: startsAt,
        settleByUserId: actorUserId,
      });
    });
  }

  acceptTime(input: Input<"acceptTime">) {
    const { startsAt, now } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      if (
        !(await notStarted(tx, challenge)) ||
        challenge.settleByUserId !== opponentUserId ||
        challenge.settleAt?.getTime() !== startsAt.getTime() ||
        startsAt <= now
      ) {
        return false;
      }
      return this.change(tx, input, opponentUserId, "ARENA_TIME_CHANGED", {
        startsAt,
        settleAt: null,
        settleByUserId: null,
      });
    });
  }

  refuseTime(input: Input<"refuseTime">) {
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      if (challenge.status !== "ACCEPTED" || challenge.settleByUserId !== opponentUserId)
        return false;
      await tx.arenaChallenge.update({
        where: { id: challenge.id },
        data: { settleAt: null, settleByUserId: null, updatedAt: input.now },
      });
      return true;
    });
  }

  proposeSettle(input: Input<"proposeSettle">) {
    const { actorUserId, startsAt, now } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      if (challenge.status !== "DISPUTED") return false;
      const silence = silenceAfter(now);
      return this.change(tx, input, opponentUserId, "ARENA_SETTLE_PROPOSED", {
        settleAt: startsAt,
        settleByUserId: actorUserId,
        resultDueAt: startsAt < silence ? startsAt : silence,
      });
    });
  }

  acceptSettle(input: Input<"acceptSettle">) {
    const { challengeId, startsAt, now } = input;
    return changeAgreedChallenge(this.database, input, async (tx, challenge, opponentUserId) => {
      if (
        challenge.status !== "DISPUTED" ||
        challenge.settleByUserId !== opponentUserId ||
        challenge.settleAt?.getTime() !== startsAt.getTime() ||
        startsAt <= now
      ) {
        return false;
      }
      // An earlier vote that decided nothing leaves no trace in the new one.
      await tx.arenaChallengeStream.deleteMany({ where: { challengeId } });
      await tx.arenaChallengeVote.deleteMany({ where: { challengeId } });
      return this.change(tx, input, opponentUserId, "ARENA_CHALLENGE_ACCEPTED", {
        status: "ACCEPTED",
        decidedBy: "CROWD",
        visibility: "PUBLIC",
        startsAt,
        place: null,
        settleAt: null,
        settleByUserId: null,
        resultDueAt: null,
        voteClosesAt: null,
        voteSettledAt: null,
        challengerVotes: null,
        challengedVotes: null,
      });
    });
  }

  leave(input: Input<"leave">) {
    return changeAgreedChallenge(
      this.database,
      input,
      async (tx, { status }, opponentUserId) =>
        status === "DISPUTED" &&
        this.change(tx, input, opponentUserId, "ARENA_NO_RESULT", noResult(input.now)),
    );
  }

  /** Writes where the challenge now stands and tells the other athlete. */
  private async change(
    tx: Prisma.TransactionClient,
    { challengeId, actorUserId, now }: Input<"leave">,
    recipientUserId: string,
    type: string,
    data: Prisma.ArenaChallengeUpdateInput,
  ) {
    await tx.arenaChallenge.update({
      where: { id: challengeId },
      data: { ...data, updatedAt: now },
    });
    await notify(tx, { type, challengeId, recipientUserId, actorUserId, occurredAt: now });
    return true;
  }
}
