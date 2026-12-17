import { tournamentInvitationNotificationSchema } from "@hooma/contracts/notifications";
import { teamCapabilityUserWhere, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createTournamentInvitationNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const notice = tournamentInvitationNotificationSchema.parse(event.payload);
    const invited = notice.type === "TOURNAMENT_TEAM_INVITED";
    const status = invited
      ? "INVITED"
      : notice.type === "TOURNAMENT_TEAM_INVITE_ACCEPTED"
        ? "ACCEPTED"
        : "REJECTED";
    const save = async (recipientUserId: string) => {
      // Use the domain transition, not the delivery attempt, as the dedupe identity.
      const dedupeKey = `tournament-invite:${notice.entryId}:${notice.revision}:${recipientUserId}`;
      await database.userNotification.upsert({
        where: { dedupeKey },
        create: {
          type: notice.type,
          contextType: "TOURNAMENT",
          contextId: `${notice.tournamentId}:${notice.entryId}`,
          recipientUserId,
          actorUserId: notice.actorUserId,
          createdAt: new Date(notice.occurredAt),
          dedupeKey,
        },
        update: {},
      });
    };
    let cursor: string | undefined;
    while (true) {
      const entry = await database.tournamentEntry.findFirst({
        where: {
          id: notice.entryId,
          tournamentId: notice.tournamentId,
          revision: notice.revision,
          status,
          ...(invited && {
            tournament: { status: "REGISTRATION_OPEN" },
            team: {
              status: "ACTIVE",
              OR: [{ communityId: null }, { community: { visibility: "PUBLIC" } }],
            },
          }),
        },
        select: {
          tournament: { select: { organizerUserId: true } },
          team: { select: { id: true, communityId: true } },
        },
      });
      if (!entry) return;
      if (!invited) {
        await save(entry.tournament.organizerUserId);
        return;
      }
      const recipients = await database.user.findMany({
        where: {
          ...teamCapabilityUserWhere(entry.team.id, entry.team.communityId, "MANAGE_TEAM_EVENTS"),
          ...(cursor && { id: { gt: cursor } }),
        },
        orderBy: { id: "asc" },
        take: 200,
        select: { id: true },
      });
      for (const recipient of recipients) await save(recipient.id);
      if (recipients.length < 200) return;
      cursor = recipients.at(-1)!.id;
    }
  };
}
