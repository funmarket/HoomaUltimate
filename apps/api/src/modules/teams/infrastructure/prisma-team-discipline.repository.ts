import { Prisma, type PrismaClient } from "@hooma/database";
import { enqueueTeamActivityNotice } from "./team-activity-notification-outbox.js";
import {
  teamRoomSuspensionEndsAt,
  yellowCompletesRed,
  TEAM_YELLOW_CARDS_PER_RED,
} from "../domain/team-discipline-policy.js";
import type {
  IssueYellowResult,
  TeamDisciplineCardRecord,
  TeamDisciplineRepository,
  VoidCardResult,
} from "../application/team-discipline.repository.js";

const cardSelect = {
  id: true,
  teamId: true,
  userId: true,
  kind: true,
  issuedByUserId: true,
  gameId: true,
  reason: true,
  suspendedUntil: true,
  consumedByRedId: true,
  voidedAt: true,
  voidReason: true,
  createdAt: true,
} as const;

/** Aggregate effective coach-issued cards without returning Teams ledger records. */
export async function readPlayerCoachCardsBatch(db: PrismaClient, userIds: readonly string[]) {
  const values = new Map(
    userIds.map((id) => [id, { yellowCards: 0, redCards: 0, scoringYellowCards: 0 }]),
  );
  if (!userIds.length) return values;
  const totals = await db.$queryRaw<
    { userId: string; yellowCards: number; redCards: number; scoringYellowCards: number }[]
  >`
    WITH active AS (
      SELECT id, "userId", "teamId", kind, "consumedByRedId"
      FROM "TeamDisciplineCard"
      WHERE "userId" IN (${Prisma.join(userIds)}) AND "voidedAt" IS NULL
    ), paired AS (
      SELECT red.id, red."userId" FROM active yellow
      JOIN active red ON red.id = yellow."consumedByRedId" AND red."teamId" = yellow."teamId"
        AND red."userId" = yellow."userId"
      WHERE yellow.kind = 'YELLOW' AND red.kind = 'RED'
      GROUP BY red.id, red."userId" HAVING COUNT(*) >= 2
    )
    SELECT active."userId",
      COUNT(*) FILTER (WHERE kind = 'YELLOW')::int AS "yellowCards",
      COUNT(*) FILTER (WHERE kind = 'RED')::int AS "redCards",
      (COUNT(*) FILTER (WHERE kind = 'YELLOW') -
        (SELECT COUNT(*) FROM paired WHERE paired."userId" = active."userId"))::int AS "scoringYellowCards"
    FROM active GROUP BY active."userId"
  `;
  for (const { userId, ...row } of totals) values.set(userId, row);
  return values;
}

export class PrismaTeamDisciplineRepository implements TeamDisciplineRepository {
  constructor(private readonly db: PrismaClient) {}

  issueYellow(input: {
    teamId: string;
    userId: string;
    issuedByUserId: string;
    gameId: string | null;
    reason: string;
    now: Date;
  }): Promise<IssueYellowResult> {
    const { teamId, userId, issuedByUserId, gameId, reason, now } = input;
    return this.db.$transaction(async (tx) => {
      // Serialises every card change for this player in this Team (issue and void alike).
      const locked = await tx.$queryRaw<{ active: boolean }[]>`
        SELECT "active" FROM "TeamPlayer" WHERE "teamId" = ${teamId} AND "userId" = ${userId} FOR UPDATE`;
      if (!locked[0]?.active) return { status: "NOT_ACTIVE_PLAYER" } as const;
      const open = await tx.teamDisciplineCard.findMany({
        where: { teamId, userId, kind: "YELLOW", voidedAt: null, consumedByRedId: null },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      const yellow = await tx.teamDisciplineCard.create({
        data: { teamId, userId, kind: "YELLOW", issuedByUserId, gameId, reason, createdAt: now },
        select: cardSelect,
      });
      const notify = (type: "TEAM_YELLOW_CARD_ISSUED" | "TEAM_RED_CARD_ISSUED", cardId: string) =>
        enqueueTeamActivityNotice(tx, {
          type,
          referenceId: teamId,
          recipientUserId: userId,
          cardId,
          actorUserId: issuedByUserId,
        });
      await notify("TEAM_YELLOW_CARD_ISSUED", yellow.id);
      if (!yellowCompletesRed(open.length)) return { status: "ISSUED", yellow, red: null } as const;
      const red = await tx.teamDisciplineCard.create({
        data: {
          teamId,
          userId,
          kind: "RED",
          issuedByUserId,
          gameId,
          reason: "Second Yellow Card",
          suspendedUntil: teamRoomSuspensionEndsAt(now),
          createdAt: now,
        },
        select: cardSelect,
      });
      const consumed = [
        ...open.slice(0, TEAM_YELLOW_CARDS_PER_RED - 1).map((row) => row.id),
        yellow.id,
      ];
      await tx.teamDisciplineCard.updateMany({
        where: { id: { in: consumed } },
        data: { consumedByRedId: red.id },
      });
      await notify("TEAM_RED_CARD_ISSUED", red.id);
      return {
        status: "ISSUED",
        yellow: { ...yellow, consumedByRedId: red.id },
        red,
      } as const;
    });
  }

  voidCard(input: {
    teamId: string;
    cardId: string;
    voidedByUserId: string;
    reason: string;
    now: Date;
  }): Promise<VoidCardResult> {
    const { teamId, cardId, voidedByUserId, reason, now } = input;
    return this.db.$transaction(async (tx) => {
      const card = await tx.teamDisciplineCard.findFirst({
        where: { id: cardId, teamId },
        select: { userId: true, consumedByRedId: true },
      });
      if (!card) return { status: "NOT_FOUND" } as const;
      await tx.$queryRaw`
        SELECT "id" FROM "TeamPlayer" WHERE "teamId" = ${teamId} AND "userId" = ${card.userId} FOR UPDATE`;
      const current = await tx.teamDisciplineCard.findUniqueOrThrow({
        where: { id: cardId },
        select: { voidedAt: true },
      });
      if (current.voidedAt) return { status: "ALREADY_VOIDED" } as const;
      const updated = await tx.teamDisciplineCard.update({
        where: { id: cardId },
        data: { voidedAt: now, voidedByUserId, voidReason: reason },
        select: cardSelect,
      });
      const voidedNotice = (voidedCardId: string) =>
        enqueueTeamActivityNotice(tx, {
          type: "TEAM_CARD_VOIDED",
          referenceId: teamId,
          recipientUserId: card.userId,
          cardId: voidedCardId,
          actorUserId: voidedByUserId,
        });
      await voidedNotice(cardId);
      // A Red whose Yellow is corrected away no longer stands: lift it (and its suspension) too.
      if (card.consumedByRedId) {
        const lifted = await tx.teamDisciplineCard.updateMany({
          where: { id: card.consumedByRedId, voidedAt: null },
          data: {
            voidedAt: now,
            voidedByUserId,
            voidReason: "A Yellow Card behind this Red was voided",
          },
        });
        if (lifted.count > 0) await voidedNotice(card.consumedByRedId);
      }
      return { status: "VOIDED", card: updated } as const;
    });
  }

  list(teamId: string, userId: string | null): Promise<TeamDisciplineCardRecord[]> {
    return this.db.teamDisciplineCard.findMany({
      where: { teamId, ...(userId ? { userId } : {}) },
      orderBy: { createdAt: "desc" },
      select: cardSelect,
    });
  }

  listReds(teamId: string, userId: string) {
    return this.db.teamDisciplineCard.findMany({
      where: { teamId, userId, kind: "RED" },
      select: { suspendedUntil: true, voidedAt: true },
    });
  }

  async gameInvolvesTeam(gameId: string, teamId: string): Promise<boolean> {
    const game = await this.db.teamGame.findFirst({
      where: { id: gameId, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
      select: { id: true },
    });
    return game !== null;
  }
}
