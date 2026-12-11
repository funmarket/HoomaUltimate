import { teamOfferNotificationSchema } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createTeamOfferNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = teamOfferNotificationSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Team offer notification intent");
    const { type, offerId, recipientUserId, actorUserId, occurredAt } = parsed.data;
    if (recipientUserId === actorUserId) return;

    const createdAt = new Date(occurredAt);
    if (type === "TEAM_OFFER_RECEIVED") {
      const activeOffer = await database.teamPlayerOffer.findFirst({
        where: {
          id: offerId,
          targetUserId: recipientUserId,
          status: "PENDING",
          createdAt,
          team: { status: "ACTIVE" },
        },
        select: { id: true },
      });
      if (!activeOffer) return;
    }

    const dedupeKey = `team-offer:${event.id}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        type,
        recipientUserId,
        actorUserId,
        contextType: "TEAM",
        contextId: offerId,
        createdAt,
        dedupeKey,
      },
      update: {},
    });
  };
}
