import { createHash } from "node:crypto";
import {
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  whistleNotificationRequestedSchema,
} from "@hooma/contracts/whistle";
import { readVenueBookingWhistleParties } from "@hooma/api/venue-booking-whistle";
import {
  utcTimestamp,
  Prisma,
  createRideEligibility,
  MAX_PUBLIC_RECIPIENT_CANDIDATES,
  type PrismaClient,
} from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";
import { notificationParticipantPage } from "../whistle/whistle-notification-participants.js";

export function createWhistleNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = whistleNotificationRequestedSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Whistle notification intent");
    const payload = parsed.data;
    const type =
      payload.contextType === "USER_DIRECT"
        ? "DIRECT_USER_WHISTLE"
        : payload.contextType === "VENUE_BOOKING"
          ? "VENUE_BOOKING_WHISTLE"
          : "RIDE_WHISTLE";
    await database.$transaction(async (tx) => {
      // Serialize with cleanup, binding the audience cutoff to original metadata.
      const [active] = await tx.$queryRaw<Array<{ expiresAt: Date }>>(Prisma.sql`
        SELECT "expiresAt" FROM "WhistleMetadata"
        WHERE "id" = ${payload.whistleId} AND "authorUserId" = ${payload.actorUserId}
          AND "contextType"::text = ${payload.contextType} AND "contextId" = ${payload.contextId}
          AND "createdAt" = ${utcTimestamp(new Date(payload.createdAt))} AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
        FOR SHARE
      `);
      if (!active) return;
      const ride = createRideEligibility(tx);
      let recipients: string[] = [];
      let continuation: string | undefined;
      if (payload.publicParticipants) {
        const actor = await ride.authorizePublicOpenRequestActor(
          payload.contextId,
          payload.actorUserId,
        );
        if (!actor?.actorIsOwner) return;
        const candidates = await notificationParticipantPage(
          tx,
          payload,
          MAX_PUBLIC_RECIPIENT_CANDIDATES + 1,
        );
        const page = candidates.slice(0, MAX_PUBLIC_RECIPIENT_CANDIDATES);
        recipients = await ride.filterPublicRequestRecipients(payload.contextId, page);
        if (candidates.length > page.length) continuation = page.at(-1);
      } else if (payload.contextType === "RIDE") {
        const actor = await ride.authorizePublicOpenRequestActor(
          payload.contextId,
          payload.actorUserId,
        );
        if (!actor || actor.actorIsOwner || actor.ownerUserId !== payload.recipientUserId) return;
        recipients = await ride.filterPublicRequestRecipients(payload.contextId, [
          actor.ownerUserId,
        ]);
      } else if (payload.contextType === "RIDE_REQUEST_RESPONSE") {
        const selection = await ride.resolveLiveSelectedCounterpart(
          payload.contextId,
          payload.actorUserId,
        );
        // Never redirect an old intent to a replacement selection or changed counterpart.
        if (!selection || selection.counterpartUserId !== payload.recipientUserId) return;
        recipients = [selection.counterpartUserId];
      } else if (payload.contextType === "VENUE_BOOKING") {
        // Venues answers again at delivery: a closed booking or a revoked manager hears nothing.
        const parties = await readVenueBookingWhistleParties(tx, payload.contextId);
        const recipient = payload.recipientUserId;
        if (!parties?.live || !recipient) return;
        const booker = parties.bookerId;
        const managers = parties.managerIds;
        const allowed =
          payload.actorUserId === booker
            ? managers.includes(recipient)
            : recipient === booker && managers.includes(payload.actorUserId);
        if (!allowed) return;
        recipients = [recipient];
      } else if (payload.recipientUserId) {
        if ([payload.actorUserId, payload.recipientUserId].sort().join(":") !== payload.contextId)
          return;
        recipients = [payload.recipientUserId];
      }
      const ids = [...new Set(recipients)].filter((id) => id !== payload.actorUserId);
      if (ids.length)
        await tx.userNotification.createMany({
          data: ids.map((recipientUserId) => ({
            recipientUserId,
            actorUserId: payload.actorUserId,
            contextType: payload.contextType,
            contextId: payload.contextId,
            whistleId: payload.whistleId,
            type,
            createdAt: new Date(payload.createdAt),
            expiresAt: active.expiresAt,
          })),
          skipDuplicates: true,
        });
      if (continuation) {
        // Existing Outbox, deterministic continuation; batch delivery and continuation are atomic.
        const id = createHash("sha256")
          .update(JSON.stringify([payload.whistleId, continuation]))
          .digest("hex");
        await tx.outboxEvent.upsert({
          where: { id },
          create: {
            id,
            topic: WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
            payload: { ...payload, afterUserId: continuation },
          },
          update: {},
        });
      }
    });
  };
}
