import { teamActivityNotificationSchema } from "@hooma/contracts/notifications";
import { teamCapabilityUserWhere, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createTeamActivityNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const notice = teamActivityNotificationSchema.parse(event.payload);
    const occurredAt = new Date(notice.occurredAt);
    const save = async (recipientUserId: string) => {
      if (recipientUserId === notice.actorUserId) return;
      const dedupeKey = `team-activity:${event.id}:${recipientUserId}`;
      await database.userNotification.upsert({
        where: { dedupeKey },
        create: {
          type: notice.type,
          contextType: "TEAM",
          contextId: notice.referenceId,
          actorUserId: notice.actorUserId,
          recipientUserId,
          createdAt: occurredAt,
          dedupeKey,
        },
        update: {},
      });
    };
    if (notice.type === "TEAM_MEMBERSHIP_REMOVED") {
      if (!notice.recipientUserId) throw new Error("Missing removed Team member");
      const membership = await database.teamPlayer.findFirst({
        where: {
          teamId: notice.referenceId,
          userId: notice.recipientUserId,
          active: false,
          leftAt: { lte: occurredAt },
          joinedAt: { lte: occurredAt },
        },
        select: { id: true },
      });
      if (membership) await save(notice.recipientUserId);
      return;
    }
    const expectedStatus =
      notice.type === "TEAM_CHALLENGE_RECEIVED"
        ? "PENDING"
        : notice.type === "TEAM_CHALLENGE_ACCEPTED"
          ? "ACCEPTED"
          : "DECLINED";
    // Re-read before every page, so revoked capabilities and a withdrawn challenge do not fan out.
    let cursor: string | undefined;
    while (true) {
      const challenge = await database.teamChallenge.findFirst({
        where: { id: notice.referenceId, status: expectedStatus },
        select: {
          challengerTeam: { select: { id: true, communityId: true, status: true } },
          challengedTeam: { select: { id: true, communityId: true, status: true } },
        },
      });
      if (
        !challenge ||
        challenge.challengerTeam.status !== "ACTIVE" ||
        challenge.challengedTeam.status !== "ACTIVE"
      )
        return;
      const incoming = notice.type === "TEAM_CHALLENGE_RECEIVED";
      const team = incoming ? challenge.challengedTeam : challenge.challengerTeam;
      const recipients = await database.user.findMany({
        where: {
          ...teamCapabilityUserWhere(
            team.id,
            team.communityId,
            incoming ? "RESPOND_TO_CHALLENGE" : "CREATE_CHALLENGE",
          ),
          id: { not: notice.actorUserId, ...(cursor ? { gt: cursor } : {}) },
        },
        select: { id: true },
        orderBy: { id: "asc" },
        take: 200,
      });
      for (const recipient of recipients) await save(recipient.id);
      if (recipients.length < 200) return;
      cursor = recipients.at(-1)!.id;
    }
  };
}
