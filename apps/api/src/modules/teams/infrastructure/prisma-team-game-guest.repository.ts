import { lockTeamGame } from "./team-game-officiating-roster.js";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";
import type { PrismaClient } from "@hooma/database";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type {
  GuestInviteResult,
  GuestRespondResult,
  TeamGameGuestGame,
  TeamGameGuestInviteView,
  TeamGameGuestRepository,
} from "../application/team-game-guest.repository.js";

const inviteSelect = {
  id: true,
  gameId: true,
  side: true,
  status: true,
  createdAt: true,
  invitedUserId: true,
  invitedUser: { select: { presentation: { select: { username: true } } } },
  game: {
    select: {
      scheduledAt: true,
      homeTeam: { select: { name: true } },
      awayTeam: { select: { name: true } },
    },
  },
} as const;

type InviteRow = {
  id: string;
  gameId: string;
  side: TeamGameSide;
  status: TeamGameGuestInviteView["status"];
  createdAt: Date;
  invitedUserId: string;
  invitedUser: { presentation: { username: string } | null };
  game: { scheduledAt: Date | null; homeTeam: { name: string }; awayTeam: { name: string } };
};

function toView(row: InviteRow): TeamGameGuestInviteView {
  const home = row.side === "HOME";
  return {
    id: row.id,
    gameId: row.gameId,
    side: row.side,
    status: row.status,
    createdAt: row.createdAt,
    invitedUserId: row.invitedUserId,
    invitedUsername: row.invitedUser.presentation?.username ?? null,
    teamName: home ? row.game.homeTeam.name : row.game.awayTeam.name,
    opponentName: home ? row.game.awayTeam.name : row.game.homeTeam.name,
    scheduledAt: row.game.scheduledAt,
  };
}

export class PrismaTeamGameGuestRepository implements TeamGameGuestRepository {
  constructor(private readonly db: PrismaClient) {}

  getGame(gameId: string): Promise<TeamGameGuestGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: { id: true, status: true, homeTeamId: true, awayTeamId: true },
    });
  }

  async findUserIdByUsername(username: string): Promise<string | null> {
    const row = await this.db.userPresentation.findFirst({
      where: { username: { equals: username, mode: "insensitive" } },
      select: { userId: true },
    });
    return row?.userId ?? null;
  }

  invite(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    invitedUserId: string;
    invitedByUserId: string;
  }): Promise<GuestInviteResult> {
    const { gameId, teamId, side, invitedUserId, invitedByUserId } = input;
    return this.db.$transaction(async (tx) => {
      const participant = await tx.teamGameParticipant.findUnique({
        where: { gameId_userId: { gameId, userId: invitedUserId } },
        select: { side: true, removedAt: true },
      });
      if (participant) {
        if (participant.side !== side) return "ON_OTHER_SIDE";
        if (!participant.removedAt) return "ALREADY_IN_SQUAD";
      }
      const existing = await tx.teamGameGuestInvite.findUnique({
        where: { gameId_invitedUserId: { gameId, invitedUserId } },
        select: { id: true, status: true, side: true },
      });
      if (existing?.status === "PENDING" && existing.side === side) return "ALREADY_PENDING";
      if (existing?.status === "PENDING") return "ON_OTHER_SIDE";
      if (existing) {
        await tx.teamGameGuestInvite.update({
          where: { id: existing.id },
          data: {
            status: "PENDING",
            side,
            teamId,
            invitedByUserId,
            respondedAt: null,
            createdAt: new Date(),
          },
        });
        await enqueueTeamGameNotice(tx, {
          type: "TEAM_GAME_GUEST_INVITED",
          gameId,
          referenceId: existing.id,
          actorUserId: invitedByUserId,
        });
        return "INVITED";
      }
      const created = await tx.teamGameGuestInvite.create({
        data: { gameId, teamId, side, invitedUserId, invitedByUserId },
        select: { id: true },
      });
      await enqueueTeamGameNotice(tx, {
        type: "TEAM_GAME_GUEST_INVITED",
        gameId,
        referenceId: created.id,
        actorUserId: invitedByUserId,
      });
      return "INVITED";
    });
  }

  async listForGame(gameId: string, side: TeamGameSide): Promise<TeamGameGuestInviteView[]> {
    const rows = await this.db.teamGameGuestInvite.findMany({
      where: { gameId, side, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: inviteSelect,
    });
    return rows.map(toView);
  }

  getInviteGame(inviteId: string) {
    return this.db.teamGameGuestInvite.findUnique({
      where: { id: inviteId },
      select: { gameId: true, teamId: true },
    });
  }

  async cancel(inviteId: string): Promise<"CANCELLED" | "NOT_PENDING"> {
    const { count } = await this.db.teamGameGuestInvite.updateMany({
      where: { id: inviteId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    return count ? "CANCELLED" : "NOT_PENDING";
  }

  async listIncoming(userId: string): Promise<TeamGameGuestInviteView[]> {
    const rows = await this.db.teamGameGuestInvite.findMany({
      where: {
        invitedUserId: userId,
        status: "PENDING",
        game: { status: { in: ["SCHEDULING", "CONFIRMED"] } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: inviteSelect,
    });
    return rows.map(toView);
  }

  respond(input: {
    inviteId: string;
    userId: string;
    accept: boolean;
  }): Promise<GuestRespondResult> {
    const { inviteId, userId, accept } = input;
    return this.db.$transaction(async (tx) => {
      const target = await tx.teamGameGuestInvite.findUnique({
        where: { id: inviteId },
        select: { gameId: true, invitedUserId: true },
      });
      if (!target || target.invitedUserId !== userId) return "NOT_FOUND";
      await lockTeamGame(tx, target.gameId);
      const invite = await tx.teamGameGuestInvite.findUnique({
        where: { id: inviteId },
        select: {
          id: true,
          gameId: true,
          teamId: true,
          side: true,
          status: true,
          invitedUserId: true,
          invitedByUserId: true,
          game: { select: { status: true } },
        },
      });
      if (!invite || invite.invitedUserId !== userId) return "NOT_FOUND";
      if (invite.status !== "PENDING") return "NOT_PENDING";
      const now = new Date();
      if (!accept) {
        await tx.teamGameGuestInvite.update({
          where: { id: invite.id },
          data: { status: "DECLINED", respondedAt: now },
        });
        return "DECLINED";
      }
      if (
        invite.game.status === "COMPLETED" ||
        invite.game.status === "CANCELLED" ||
        invite.game.status === "ABANDONED"
      )
        return "CLOSED";
      const participant = await tx.teamGameParticipant.findUnique({
        where: { gameId_userId: { gameId: invite.gameId, userId } },
        select: { id: true, side: true, removedAt: true },
      });
      if (participant && participant.side !== invite.side) return "ON_OTHER_SIDE";
      if (participant) {
        if (participant.removedAt)
          await tx.teamGameParticipant.update({
            where: { id: participant.id },
            data: { removedAt: null, selectedByUserId: invite.invitedByUserId, selectedAt: now },
          });
      } else {
        await tx.teamGameParticipant.create({
          data: {
            gameId: invite.gameId,
            teamId: invite.teamId,
            side: invite.side,
            userId,
            teamPlayerId: null,
            source: "GUEST",
            selectedByUserId: invite.invitedByUserId,
          },
        });
      }
      await tx.teamGameGuestInvite.update({
        where: { id: invite.id },
        data: { status: "ACCEPTED", respondedAt: now },
      });
      return "ACCEPTED";
    });
  }
}
