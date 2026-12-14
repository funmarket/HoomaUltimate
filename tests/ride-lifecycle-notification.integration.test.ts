import assert from "node:assert/strict";
import test from "node:test";
import {
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  notificationInboxClientView,
  userNotificationPageSchema,
} from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { PrismaUserNotificationRepository } from "../apps/api/src/modules/notifications/infrastructure/prisma-user-notification.repository.js";
import { UserNotificationService } from "../apps/api/src/modules/notifications/application/user-notification.service.js";
import { createRideLifecycleNotificationHandler } from "../apps/worker/src/notifications/ride-lifecycle-notification.js";

const db = getDatabaseClient();

test("Ride lifecycle delivery revalidates Request membership, deduplicates and preserves readAt", async () => {
  const [owner, driver, outsider] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const request = await db.rideRequest.create({
    data: {
      requesterUserId: owner.id,
      customDestinationLabel: "Shared destination",
      pickupAreaLabel: "Public pickup area",
      desiredDepartureAt: new Date(Date.now() + 60_000),
      passengerCount: 1,
      expiresAt: new Date(Date.now() + 120_000),
    },
  });
  const response = await db.rideRequestDriverResponse.create({
    data: { rideRequestId: request.id, driverUserId: driver.id },
  });
  const eventId = `ride-notice-${request.id}`;
  const event = {
    id: eventId,
    topic: RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
    payload: {
      type: "RIDE_RESPONSE_RECEIVED",
      contextType: "RIDE_REQUEST_RESPONSE",
      contextId: request.id,
      recipientUserId: owner.id,
      actorUserId: driver.id,
      transitionId: `response-received:${response.id}`,
      responseId: response.id,
      occurredAt: new Date().toISOString(),
    },
  };
  const notifications = new PrismaUserNotificationRepository(db);
  const notificationService = new UserNotificationService(notifications);
  const deliver = createRideLifecycleNotificationHandler(db);
  try {
    await deliver(event);
    const first = userNotificationPageSchema.parse(
      await notificationService.listForRecipient(owner.id, {
        view: notificationInboxClientView,
        category: "rides",
      }),
    );
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0]?.type, "RIDE_RESPONSE_RECEIVED");
    assert.equal(first.items[0]?.actionHref, `/rides/requests/${request.id}`);
    assert.equal(first.items[0]?.contextId, request.id);

    const notificationId = first.items[0]!.id;
    await notifications.markRead(owner.id, notificationId, notificationInboxClientView);
    const readAt = (
      await db.userNotification.findUniqueOrThrow({
        where: { id: notificationId },
        select: { readAt: true },
      })
    ).readAt;
    await deliver(event);
    assert.equal(
      await db.userNotification.count({
        where: { recipientUserId: owner.id, type: "RIDE_RESPONSE_RECEIVED" },
      }),
      1,
    );
    assert.equal(
      (
        await db.userNotification.findUniqueOrThrow({
          where: { id: notificationId },
          select: { readAt: true },
        })
      ).readAt?.getTime(),
      readAt?.getTime(),
    );

    await deliver({
      ...event,
      payload: { ...event.payload, recipientUserId: outsider.id },
    });
    assert.equal(
      await db.userNotification.count({
        where: { recipientUserId: outsider.id, type: "RIDE_RESPONSE_RECEIVED" },
      }),
      0,
    );
  } finally {
    await db.outboxEvent.deleteMany({ where: { id: eventId } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, driver.id, outsider.id] } } });
  }
});
