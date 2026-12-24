import { pitchApplicationReviewedEventSchema } from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Writes one inbox notification for the Pitch applicant; replays update nothing. */
export function createPitchApplicationOutcomeNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchApplicationReviewedEventSchema.parse(event.payload);
    const type =
      payload.decision === "APPROVED"
        ? "PITCH_APPLICATION_APPROVED"
        : payload.target === "OWNER_REVISION"
          ? "PITCH_UPDATE_REJECTED"
          : "PITCH_APPLICATION_REJECTED";
    const dedupeKey = `pitch-application-outcome:${event.id}:${payload.recipientUserId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: payload.recipientUserId,
        actorUserId: payload.actorUserId,
        type,
        contextType: "PITCH_APPLICATION",
        contextId: payload.placeId,
        dedupeKey,
        createdAt: new Date(payload.reviewedAt),
      },
      update: {},
    });
  };
}
