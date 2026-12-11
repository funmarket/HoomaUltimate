import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  JoinRequestResult,
  JoinRespondResult,
  TeamJoinRequestForManager,
  TeamJoinRequestForRequester,
  TeamJoinRequestRepository,
} from "../application/team-join-request.repository.js";
import { enqueueTeamActivityNotice } from "./team-activity-notification-outbox.js";

const presentationSelect = {
  select: { username: true, displayName: true, photoUrl: true },
} as const;

export class PrismaTeamJoinRequestRepository implements TeamJoinRequestRepository {
  constructor(private readonly db: PrismaClient) {}

  async getTeamStatus(teamId: string) {
    const team = await this.db.team.findUnique({ where: { id: teamId }, select: { status: true } });
    return team?.status ?? null;
  }

  request(input: {
    teamId: string;
    requesterUserId: string;
    message: string | null;
  }): Promise<JoinRequestResult> {
    const { teamId, requesterUserId, message } = input;
    return this.db.$transaction(async (tx) => {
      const lock = JSON.stringify(["team-join-request", teamId, requesterUserId]);
      // Serialise the first sends for one Team and user, so two taps announce one request.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
      const player = await tx.teamPlayer.findFirst({
        where: { teamId, userId: requesterUserId, active: true, leftAt: null },
        select: { id: true },
      });
      if (player) return "ALREADY_PLAYER";
      const offer = await tx.teamPlayerOffer.findUnique({
        where: { teamId_targetUserId: { teamId, targetUserId: requesterUserId } },
        select: { status: true },
      });
      if (offer?.status === "PENDING") return "OFFER_PENDING";
      const current = await tx.teamJoinRequest.findUnique({
        where: { teamId_requesterUserId: { teamId, requesterUserId } },
        select: { status: true },
      });
      if (current?.status === "PENDING") return "ALREADY_PENDING";
      await tx.teamJoinRequest.upsert({
        where: { teamId_requesterUserId: { teamId, requesterUserId } },
        create: { teamId, requesterUserId, message },
        update: {
          message,
          status: "PENDING",
          createdAt: new Date(),
          respondedAt: null,
          respondedByUserId: null,
        },
      });
      await enqueueTeamActivityNotice(tx, {
        type: "TEAM_JOIN_REQUEST_RECEIVED",
        referenceId: teamId,
        actorUserId: requesterUserId,
      });
      return "REQUESTED";
    });
  }

  async isActivePlayer(teamId: string, userId: string) {
    return Boolean(
      await this.db.teamPlayer.findFirst({
        where: { teamId, userId, active: true, leftAt: null },
        select: { id: true },
      }),
    );
  }

  async findOwn(
    teamId: string,
    requesterUserId: string,
  ): Promise<TeamJoinRequestForRequester | null> {
    return this.db.teamJoinRequest.findUnique({
      where: { teamId_requesterUserId: { teamId, requesterUserId } },
      select: {
        id: true,
        status: true,
        message: true,
        createdAt: true,
        respondedAt: true,
        team: { select: { id: true, name: true, badgeUrl: true } },
      },
    });
  }

  async listPendingForTeam(teamId: string): Promise<TeamJoinRequestForManager[]> {
    const rows = await this.db.teamJoinRequest.findMany({
      where: { teamId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        teamId: true,
        message: true,
        createdAt: true,
        requesterUserId: true,
        requester: { select: { presentation: presentationSelect } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      teamId: row.teamId,
      message: row.message,
      createdAt: row.createdAt,
      requester: {
        userId: row.requesterUserId,
        username: row.requester.presentation?.username ?? null,
        displayName: row.requester.presentation?.displayName ?? null,
        photoUrl: row.requester.presentation?.photoUrl ?? null,
      },
    }));
  }

  getRequestTeam(requestId: string) {
    return this.db.teamJoinRequest.findUnique({
      where: { id: requestId },
      select: { teamId: true },
    });
  }

  async cancel(requestId: string, requesterUserId: string) {
    const result = await this.db.teamJoinRequest.updateMany({
      where: { id: requestId, requesterUserId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    if (result.count) return "CANCELLED" as const;
    const exists = await this.db.teamJoinRequest.findFirst({
      where: { id: requestId, requesterUserId },
      select: { id: true },
    });
    return exists ? ("NOT_PENDING" as const) : ("NOT_FOUND" as const);
  }

  respond(input: {
    requestId: string;
    responderUserId: string;
    accept: boolean;
  }): Promise<JoinRespondResult> {
    const { requestId, responderUserId, accept } = input;
    return this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      const rows = await tx.$queryRaw<
        { teamId: string; requesterUserId: string; status: string }[]
      >`SELECT "teamId", "requesterUserId", "status"::text AS "status" FROM "TeamJoinRequest" WHERE "id" = ${requestId} FOR UPDATE`;
      const request = rows[0];
      if (!request) return "NOT_FOUND";
      if (request.status !== "PENDING") return "NOT_PENDING";
      const now = new Date();
      await tx.teamJoinRequest.update({
        where: { id: requestId },
        data: {
          status: accept ? "ACCEPTED" : "DECLINED",
          respondedAt: now,
          respondedByUserId: responderUserId,
        },
      });
      if (accept) {
        await tx.teamPlayer.upsert({
          where: { teamId_userId: { teamId: request.teamId, userId: request.requesterUserId } },
          create: { teamId: request.teamId, userId: request.requesterUserId },
          update: { leftAt: null, joinedAt: now, active: true },
        });
        // Accepting is the roster add, so the requester hears the one outcome notice only.
      }
      await enqueueTeamActivityNotice(tx, {
        type: accept ? "TEAM_JOIN_REQUEST_ACCEPTED" : "TEAM_JOIN_REQUEST_DECLINED",
        referenceId: request.teamId,
        actorUserId: responderUserId,
        recipientUserId: request.requesterUserId,
      });
      return accept ? "ACCEPTED" : "DECLINED";
    });
  }
}
