import { enqueueTeamActivityNotice } from "./team-activity-notification-outbox.js";
import type { Prisma, PrismaClient } from "@hooma/database";
import { TeamError } from "../domain/team-error.js";
import { evaluateTeamReadiness } from "../domain/team-challenge-readiness.js";
import type { TeamChallengeAcceptanceRepository } from "../application/team-challenge-acceptance.repository.js";
import { snapshotGameSquads } from "./prisma-team-game-snapshot.js";
import { loadTeamReadinessFacts } from "./prisma-team-challenge-readiness.repository.js";

type ChallengeRow = Prisma.TeamChallengeGetPayload<object>;

async function ensureGame(tx: Prisma.TransactionClient, challenge: ChallengeRow) {
  const existed = await tx.teamGame.findUnique({
    where: { challengeId: challenge.id },
    select: { id: true },
  });
  const game = await tx.teamGame.upsert({
    where: { challengeId: challenge.id },
    create: {
      kind: "CHALLENGE",
      format: challenge.format,
      challengeId: challenge.id,
      homeTeamId: challenge.challengerTeamId,
      awayTeamId: challenge.challengedTeamId,
      scheduledAt: challenge.proposedAt,
      endsAt: challenge.proposedEndsAt,
      placeId: challenge.placeId,
      venueName: challenge.venueName,
      address: challenge.address,
      venueCity: challenge.placeId ? null : challenge.venueCity,
      venueCountryCode: challenge.placeId ? null : challenge.venueCountryCode,
      status: challenge.proposedAt && challenge.proposedEndsAt ? "CONFIRMED" : "SCHEDULING",
    },
    update: {},
  });
  // Historical games are never back-filled; only a newly created game is seeded.
  if (!existed) await snapshotGameSquads(tx, game);
}

async function assertBothTeamsReady(tx: Prisma.TransactionClient, challenge: ChallengeRow) {
  for (const [teamId, side] of [
    [challenge.challengerTeamId, "challenger"],
    [challenge.challengedTeamId, "challenged"],
  ] as const) {
    const readiness = evaluateTeamReadiness(
      challenge.format,
      await loadTeamReadinessFacts(tx, teamId, challenge.format),
    );
    if (!readiness.ready)
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_NOT_READY",
        `The ${side} Team is no longer match-ready; the Challenge stays pending`,
      );
  }
}

export class PrismaTeamChallengeAcceptanceRepository implements TeamChallengeAcceptanceRepository {
  constructor(private readonly db: PrismaClient) {}

  accept(challengeId: string, actorUserId: string) {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.teamChallenge.findUnique({ where: { id: challengeId } });
      if (!existing) return null;
      if (existing.status === "ACCEPTED") {
        await ensureGame(tx, existing);
        return existing;
      }
      if (existing.status !== "PENDING") return null;

      // Re-checked in the same transaction as the PENDING -> ACCEPTED transition.
      await assertBothTeamsReady(tx, existing);
      const transitioned = await tx.teamChallenge.updateMany({
        where: { id: challengeId, status: "PENDING" },
        data: { status: "ACCEPTED" },
      });
      const current = await tx.teamChallenge.findUnique({ where: { id: challengeId } });
      if (transitioned.count !== 1 && current?.status !== "ACCEPTED") return null;
      if (!current) return null;
      await ensureGame(tx, current);
      if (transitioned.count === 1)
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_CHALLENGE_ACCEPTED",
          referenceId: challengeId,
          actorUserId,
        });
      return current;
    });
  }
}
