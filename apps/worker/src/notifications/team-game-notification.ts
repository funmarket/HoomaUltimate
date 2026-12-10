import { teamGameNotificationSchema } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/*
 * Delivery of the Team game notices. Teams owns the triggers (an Outbox row written in the same
 * transaction as the change); this resolves the recipients, re-checks that the notice is still
 * true, then upserts the shared UserNotification. Recipients are Team responsibilities read
 * here, never a Teams service call, so delivery has no dependency on the API process.
 */

async function teamManagers(
  database: PrismaClient,
  teamId: string,
  capability: "MANAGE_TEAM_EVENTS" | "MANAGE_LINEUP",
): Promise<string[]> {
  const assignments = await database.teamResponsibilityAssignment.findMany({
    where: { teamId, revokedAt: null },
    select: { userId: true, role: true },
  });
  const assistants = assignments.filter(({ role }) => role === "ASSISTANT").map((a) => a.userId);
  const granted = assistants.length
    ? await database.teamCapabilityGrant.findMany({
        where: { teamId, capability, revokedAt: null, userId: { in: assistants } },
        select: { userId: true },
      })
    : [];
  return [
    ...assignments.filter(({ role }) => role === "COACH").map((a) => a.userId),
    ...granted.map((g) => g.userId),
  ];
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
  if (proposal?.status !== "PENDING") return [];
  const answeringTeam =
    proposal.proposedByTeamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
  return teamManagers(database, answeringTeam, "MANAGE_TEAM_EVENTS");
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
