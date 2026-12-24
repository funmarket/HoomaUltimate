import { teamGameNotificationSchema } from "@hooma/contracts/notifications";
import { teamCapabilityUserWhere, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/*
 * Delivery of the Team game notices. Teams owns the triggers (an Outbox row written in the same
 * transaction as the change); this resolves the recipients, re-checks that the notice is still
 * true, then upserts the shared UserNotification. Recipients are Team responsibilities read
 * here, never a Teams service call, so delivery has no dependency on the API process.
 */

/**
 * Everyone who may manage the Team's events: its Coach, Assistants granted the capability and
 * eligible Community managers. This is the same projection the Team challenge notices use, so
 * the audience matches who may answer the proposal.
 */
async function teamEventManagers(database: PrismaClient, teamId: string): Promise<string[]> {
  const team = await database.team.findUnique({
    where: { id: teamId },
    select: { communityId: true },
  });
  if (!team) return [];
  const managers = await database.user.findMany({
    where: teamCapabilityUserWhere(teamId, team.communityId, "MANAGE_TEAM_EVENTS"),
    select: { id: true },
  });
  return managers.map((manager) => manager.id);
}

async function resolveRecipients(
  database: PrismaClient,
  payload: ReturnType<typeof teamGameNotificationSchema.parse>,
): Promise<string[]> {
  const game = await database.teamGame.findUnique({
    where: { id: payload.gameId },
    select: { status: true, homeTeamId: true, awayTeamId: true },
  });
  if (!game) return [];
  if (payload.type === "TEAM_GAME_CANCELLED") {
    if (game.status !== "CANCELLED") return [];
    const participants = await database.teamGameParticipant.findMany({
      where: { gameId: payload.gameId, removedAt: null },
      select: { userId: true },
    });
    const coaches = await Promise.all(
      [game.homeTeamId, game.awayTeamId].map((teamId) =>
        database.teamResponsibilityAssignment.findMany({
          where: { teamId, role: "COACH", revokedAt: null },
          select: { userId: true },
        }),
      ),
    );
    return [...participants, ...coaches.flat()].map((row) => row.userId);
  }
  if (payload.type === "TEAM_GAME_SQUAD_SELECTED" || payload.type === "TEAM_GAME_SQUAD_REMOVED") {
    // Squad notices are about one player and only matter once the match is confirmed.
    if (game.status !== "CONFIRMED" || !payload.recipientUserId) return [];
    const participant = await database.teamGameParticipant.findUnique({
      where: { gameId_userId: { gameId: payload.gameId, userId: payload.recipientUserId } },
      select: { removedAt: true },
    });
    if (!participant) return [];
    const inSquad = participant.removedAt === null;
    return inSquad === (payload.type === "TEAM_GAME_SQUAD_SELECTED")
      ? [payload.recipientUserId]
      : [];
  }
  if (payload.type === "TEAM_GAME_FORMATION_STARTER") {
    // Only while the match stands and the player is still a squad starter of a published lineup.
    if (game.status !== "CONFIRMED" || !payload.recipientUserId) return [];
    const starting = await database.teamGameFormationSlot.findFirst({
      where: {
        participant: { gameId: payload.gameId, userId: payload.recipientUserId, removedAt: null },
        formation: { gameId: payload.gameId, published: true, isCurrent: true },
      },
      select: { id: true },
    });
    return starting ? [payload.recipientUserId] : [];
  }
  if (game.status === "CANCELLED" || game.status === "COMPLETED" || !payload.referenceId) return [];
  if (payload.type === "TEAM_GAME_GUEST_INVITED") {
    const invite = await database.teamGameGuestInvite.findUnique({
      where: { id: payload.referenceId },
      select: { status: true, invitedUserId: true },
    });
    return invite?.status === "PENDING" ? [invite.invitedUserId] : [];
  }
  const proposal = await database.teamGameScheduleProposal.findUnique({
    where: { id: payload.referenceId },
    select: { status: true, proposedByTeamId: true },
  });
  if (payload.type === "TEAM_GAME_SCHEDULE_DECLINED")
    return proposal?.status === "DECLINED"
      ? teamEventManagers(database, proposal.proposedByTeamId)
      : [];
  if (payload.type === "TEAM_GAME_SCHEDULE_CONFIRMED") {
    // The agreed time reaches both sides' managers and everyone in either squad.
    if (proposal?.status !== "ACCEPTED" || game.status !== "CONFIRMED") return [];
    const [home, away, squad] = await Promise.all([
      teamEventManagers(database, game.homeTeamId),
      teamEventManagers(database, game.awayTeamId),
      database.teamGameParticipant.findMany({
        where: { gameId: payload.gameId, removedAt: null },
        select: { userId: true },
      }),
    ]);
    return [...home, ...away, ...squad.map((row) => row.userId)];
  }
  if (proposal?.status !== "PENDING") return [];
  const answeringTeam =
    proposal.proposedByTeamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
  return teamEventManagers(database, answeringTeam);
}

export function createTeamGameNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = teamGameNotificationSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Team game notification intent");
    const payload = parsed.data;
    const createdAt = new Date(payload.occurredAt);
    const recipients = new Set(await resolveRecipients(database, payload));
    recipients.delete(payload.actorUserId);
    for (const recipientUserId of recipients) {
      const dedupeKey = `team-game:${event.id}:${recipientUserId}`;
      await database.userNotification.upsert({
        where: { dedupeKey },
        create: {
          type: payload.type,
          recipientUserId,
          actorUserId: payload.actorUserId,
          contextType: "TEAM",
          contextId: payload.gameId,
          createdAt,
          dedupeKey,
        },
        update: {},
      });
    }
  };
}
