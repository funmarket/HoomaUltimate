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
    if (
      notice.type === "TEAM_PLAYER_ADDED" ||
      notice.type === "TEAM_ASSISTANT_ASSIGNED" ||
      notice.type === "TEAM_ASSISTANT_REVOKED"
    ) {
      if (!notice.recipientUserId) throw new Error("Missing Team member");
      const teamId = notice.referenceId;
      const userId = notice.recipientUserId;
      // Re-check that the state still holds, so a later change does not announce a stale one.
      let holds: boolean;
      if (notice.type === "TEAM_PLAYER_ADDED") {
        holds = !!(await database.teamPlayer.findFirst({
          where: { teamId, userId, active: true, leftAt: null },
          select: { id: true },
        }));
      } else {
        const assistant = await database.teamResponsibilityAssignment.findFirst({
          where: { teamId, userId, role: "ASSISTANT", revokedAt: null },
          select: { id: true },
        });
        holds = (notice.type === "TEAM_ASSISTANT_ASSIGNED") === !!assistant;
      }
      if (holds) await save(userId);
      return;
    }
    if (
      notice.type === "TEAM_YELLOW_CARD_ISSUED" ||
      notice.type === "TEAM_RED_CARD_ISSUED" ||
      notice.type === "TEAM_CARD_VOIDED"
    ) {
      if (!notice.recipientUserId || !notice.cardId) return;
      // The exact card this notice is about: a Yellow stays a historical fact, a Red is announced
      // only while it still stands, and a void notice needs that card voided.
      const card = await database.teamDisciplineCard.findFirst({
        where: {
          id: notice.cardId,
          teamId: notice.referenceId,
          userId: notice.recipientUserId,
          createdAt: { lte: occurredAt },
          ...(notice.type === "TEAM_CARD_VOIDED"
            ? { voidedAt: { not: null } }
            : {
                kind: notice.type === "TEAM_RED_CARD_ISSUED" ? "RED" : "YELLOW",
                ...(notice.type === "TEAM_RED_CARD_ISSUED" ? { voidedAt: null } : {}),
              }),
        },
        select: { id: true },
      });
      if (card) await save(notice.recipientUserId);
      return;
    }
    if (
      notice.type === "TEAM_JOIN_REQUEST_RECEIVED" ||
      notice.type === "TEAM_JOIN_REQUEST_ACCEPTED" ||
      notice.type === "TEAM_JOIN_REQUEST_DECLINED"
    ) {
      const teamId = notice.referenceId;
      if (notice.type !== "TEAM_JOIN_REQUEST_RECEIVED") {
        if (!notice.recipientUserId) throw new Error("Missing join requester");
        const decided = await database.teamJoinRequest.findUnique({
          where: { teamId_requesterUserId: { teamId, requesterUserId: notice.recipientUserId } },
          select: { status: true },
        });
        const expected = notice.type === "TEAM_JOIN_REQUEST_ACCEPTED" ? "ACCEPTED" : "DECLINED";
        if (decided?.status === expected) await save(notice.recipientUserId);
        return;
      }
      // The requester is the actor; tell the roster managers only while the request is pending.
      const pending = await database.teamJoinRequest.findUnique({
        where: { teamId_requesterUserId: { teamId, requesterUserId: notice.actorUserId } },
        select: { status: true, team: { select: { communityId: true, status: true } } },
      });
      if (pending?.status !== "PENDING" || pending.team.status !== "ACTIVE") return;
      let cursor: string | undefined;
      while (true) {
        const managers = await database.user.findMany({
          where: {
            ...teamCapabilityUserWhere(teamId, pending.team.communityId, "MANAGE_ROSTER"),
            id: { not: notice.actorUserId, ...(cursor ? { gt: cursor } : {}) },
          },
          select: { id: true },
          orderBy: { id: "asc" },
          take: 200,
        });
        for (const manager of managers) await save(manager.id);
        if (managers.length < 200) return;
        cursor = managers.at(-1)!.id;
      }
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
