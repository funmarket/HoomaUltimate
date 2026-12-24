import type { Prisma, PrismaClient } from "@hooma/database";
import {
  TEAM_OFFER_NOTIFICATION_TOPIC,
  type TeamOfferNotification,
} from "@hooma/contracts/notifications";
import type { TeamLifecycleRepository } from "../application/team-lifecycle.repository.js";

const offerSelect = {
  id: true,
  teamId: true,
  targetUserId: true,
  offeredByUserId: true,
  message: true,
  status: true,
  createdAt: true,
  respondedAt: true,
} satisfies Prisma.TeamPlayerOfferSelect;

const offerWithTeam = {
  team: { select: { id: true, name: true, slug: true, badgeUrl: true } },
} satisfies Prisma.TeamPlayerOfferInclude;

async function enqueueOfferNotice(tx: Prisma.TransactionClient, notice: TeamOfferNotification) {
  if (notice.recipientUserId === notice.actorUserId) return;
  await tx.outboxEvent.create({
    data: {
      topic: TEAM_OFFER_NOTIFICATION_TOPIC,
      aggregateType: "TeamPlayerOffer",
      aggregateId: notice.offerId,
      payload: notice,
    },
  });
}

export class PrismaTeamLifecycleRepository implements TeamLifecycleRepository {
  constructor(private readonly db: PrismaClient) {}

  get(teamId: string) {
    return this.db.team.findUnique({
      where: { id: teamId },
      select: { createdByUserId: true, status: true },
    });
  }

  async isActive(teamId: string): Promise<boolean> {
    return Boolean(
      await this.db.team.findFirst({
        where: { id: teamId, status: "ACTIVE" },
        select: { id: true },
      }),
    );
  }

  listRecruitingTeams(userId: string) {
    return this.db.team.findMany({
      where: {
        status: "ACTIVE",
        OR: this.capabilityTeamFilters(userId, "MANAGE_ROSTER"),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        badgeUrl: true,
        city: true,
        houma: true,
      },
      orderBy: { name: "asc" },
    });
  }

  listPendingPlayerOffersForRecruiter(userId: string) {
    return this.db.teamPlayerOffer.findMany({
      where: {
        status: "PENDING",
        team: {
          status: "ACTIVE",
          OR: this.capabilityTeamFilters(userId, "MANAGE_ROSTER"),
        },
      },
      select: offerSelect,
      orderBy: { createdAt: "desc" },
    });
  }

  async isActivePlayer(teamId: string, targetUserId: string): Promise<boolean> {
    return Boolean(
      await this.db.teamPlayer.findFirst({
        where: { teamId, userId: targetUserId, active: true, leftAt: null },
        select: { id: true },
      }),
    );
  }

  upsertPlayerOffer(
    teamId: string,
    targetUserId: string,
    offeredByUserId: string,
    message: string | null,
  ) {
    return this.db.$transaction(async (tx) => {
      const pair = JSON.stringify(["team-offer", teamId, targetUserId]);
      // Serialize two first sends for the same unique pair. Lock an existing row
      // as well, so accept/decline cannot race the decision to announce a new offer.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pair}, 0))`;
      const [current] = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text FROM "TeamPlayerOffer"
        WHERE "teamId" = ${teamId} AND "targetUserId" = ${targetUserId}
        FOR UPDATE
      `;
      const isNewInvitation = current?.status !== "PENDING";
      const offer = await tx.teamPlayerOffer.upsert({
        where: { teamId_targetUserId: { teamId, targetUserId } },
        create: { teamId, targetUserId, offeredByUserId, message },
        update: {
          offeredByUserId,
          message,
          status: "PENDING",
          respondedAt: null,
          ...(isNewInvitation ? { createdAt: new Date() } : {}),
        },
        include: offerWithTeam,
      });
      if (isNewInvitation) {
        await enqueueOfferNotice(tx, {
          type: "TEAM_OFFER_RECEIVED",
          offerId: offer.id,
          recipientUserId: targetUserId,
          actorUserId: offeredByUserId,
          occurredAt: offer.createdAt.toISOString(),
        });
      }
      return offer;
    });
  }

  listIncomingPlayerOffers(targetUserId: string) {
    return this.db.teamPlayerOffer.findMany({
      where: { targetUserId, status: "PENDING", team: { status: "ACTIVE" } },
      include: {
        team: { select: { id: true, name: true, slug: true, badgeUrl: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  getPlayerOfferForTarget(offerId: string, targetUserId: string) {
    return this.db.teamPlayerOffer.findFirst({
      where: { id: offerId, targetUserId },
      select: offerSelect,
    });
  }

  async acceptPlayerOffer(offerId: string, targetUserId: string) {
    return this.db.$transaction(async (tx) => {
      const respondedAt = new Date();
      const changed = await tx.teamPlayerOffer.updateMany({
        where: { id: offerId, targetUserId, status: "PENDING", team: { status: "ACTIVE" } },
        data: { status: "ACCEPTED", respondedAt },
      });
      if (changed.count !== 1) return null;

      const offer = await tx.teamPlayerOffer.findUniqueOrThrow({
        where: { id: offerId },
        include: offerWithTeam,
      });
      await tx.teamPlayer.upsert({
        where: { teamId_userId: { teamId: offer.teamId, userId: targetUserId } },
        create: { teamId: offer.teamId, userId: targetUserId },
        update: { leftAt: null, active: true, joinedAt: new Date() },
      });

      await this.enqueueOfferResponse(tx, offer, "TEAM_OFFER_ACCEPTED", respondedAt);
      return offer;
    });
  }

  async declinePlayerOffer(offerId: string, targetUserId: string) {
    return this.db.$transaction(async (tx) => {
      const respondedAt = new Date();
      const changed = await tx.teamPlayerOffer.updateMany({
        where: { id: offerId, targetUserId, status: "PENDING" },
        data: { status: "DECLINED", respondedAt },
      });
      if (changed.count !== 1) return null;
      const result = await tx.teamPlayerOffer.findUniqueOrThrow({
        where: { id: offerId },
        include: offerWithTeam,
      });
      await this.enqueueOfferResponse(tx, result, "TEAM_OFFER_DECLINED", respondedAt);
      return result;
    });
  }

  async archive(teamId: string): Promise<void> {
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await tx.team.update({ where: { id: teamId }, data: { status: "ARCHIVED" } });
      await tx.teamPlayer.updateMany({
        where: { teamId, leftAt: null, active: true },
        data: { leftAt: now, active: false },
      });
      await tx.teamResponsibilityAssignment.updateMany({
        where: { teamId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.teamCapabilityGrant.updateMany({
        where: { teamId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.teamLineup.updateMany({
        where: { teamId, active: true },
        data: { active: false, isCurrent: false },
      });
      await tx.teamPlayerOffer.updateMany({
        where: { teamId, status: "PENDING" },
        data: { status: "DECLINED", respondedAt: now },
      });
      await tx.teamChallenge.updateMany({
        where: {
          status: "PENDING",
          OR: [{ challengerTeamId: teamId }, { challengedTeamId: teamId }],
        },
        data: { status: "CANCELLED" },
      });
      await tx.teamGame.updateMany({
        where: {
          status: { in: ["SCHEDULING", "CONFIRMED"] },
          OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
        },
        data: { status: "CANCELLED" },
      });
    });
  }

  private async enqueueOfferResponse(
    tx: Prisma.TransactionClient,
    offer: { id: string; teamId: string; offeredByUserId: string; targetUserId: string },
    type: "TEAM_OFFER_ACCEPTED" | "TEAM_OFFER_DECLINED",
    respondedAt: Date,
  ) {
    if (offer.offeredByUserId === offer.targetUserId) return;
    const authorizedManager = await tx.team.findFirst({
      where: {
        id: offer.teamId,
        status: "ACTIVE",
        OR: this.capabilityTeamFilters(offer.offeredByUserId, "MANAGE_ROSTER"),
      },
      select: { id: true },
    });
    if (!authorizedManager) return;
    await enqueueOfferNotice(tx, {
      type,
      offerId: offer.id,
      recipientUserId: offer.offeredByUserId,
      actorUserId: offer.targetUserId,
      occurredAt: respondedAt.toISOString(),
    });
  }

  private capabilityTeamFilters(
    userId: string,
    capability: "MANAGE_ROSTER",
  ): Prisma.TeamWhereInput[] {
    return [
      { responsibilities: { some: { userId, role: "COACH", revokedAt: null } } },
      {
        AND: [
          { responsibilities: { some: { userId, role: "ASSISTANT", revokedAt: null } } },
          { capabilityGrants: { some: { userId, capability, revokedAt: null } } },
        ],
      },
      {
        community: {
          memberships: { some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } } },
        },
      },
    ];
  }
}
