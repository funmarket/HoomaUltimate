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
import { PrismaRideRequestResponseRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-request-response.repository.js";
import { PrismaRideRequestRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-request.repository.js";
import { PrismaRideParticipationRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-participation.repository.js";
import { expireDueRides } from "../apps/worker/src/rides/ride-expiry.js";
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

test("Ride actions enqueue notices and delayed delivery follows the recorded attempt", async () => {
  const [owner, driver, otherDriver] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const now = Date.now();
  const request = await db.rideRequest.create({
    data: {
      requesterUserId: owner.id,
      context: "GENERAL",
      endpointPolicy: "CURRENT_LOCATION_PICKUP",
      pickupLocationLabel: "Confirmed pickup",
      pickupLatitude: 36.8,
      pickupLongitude: 10.2,
      customDestinationLabel: "Match destination",
      pickupAreaLabel: "Public pickup area",
      desiredDepartureAt: new Date(now + 60_000),
      passengerCount: 1,
      expiresAt: new Date(now + 120_000),
    },
  });
  const expiringRequest = await db.rideRequest.create({
    data: {
      requesterUserId: owner.id,
      customDestinationLabel: "Destination",
      pickupAreaLabel: "Pickup area",
      desiredDepartureAt: new Date(now + 60_000),
      passengerCount: 1,
      expiresAt: new Date(now + 120_000),
    },
  });
  const offer = await db.rideOffer.create({
    data: {
      driverUserId: driver.id,
      customDestinationLabel: "Offer destination",
      originAreaLabel: "Public start area",
      departureAt: new Date(now + 100_000),
      totalSeats: 1,
    },
  });
  const deliver = createRideLifecycleNotificationHandler(db);
  const responses = new PrismaRideRequestResponseRepository(db);
  const requests = new PrismaRideRequestRepository(db);
  const participations = new PrismaRideParticipationRepository(db);
  try {
    const response = await responses.submit({ rideRequestId: request.id, driverUserId: driver.id });
    await responses.submit({ rideRequestId: request.id, driverUserId: otherDriver.id });
    await responses.submit({ rideRequestId: request.id, driverUserId: driver.id });
    await responses.decide({
      rideRequestId: request.id,
      responseId: response.id,
      requesterUserId: owner.id,
      decision: "ACCEPTED",
    });
    await requests.updateStatus(request.id, owner.id, "COMPLETED");

    const seat = await participations.requestParticipation(offer.id, owner.id, {
      seatCount: 1,
      termsVersion: offer.termsVersion,
    });
    assert.ok(seat);
    await participations.updateParticipationStatus({
      rideOfferId: offer.id,
      participationId: seat.id,
      actorUserId: owner.id,
      status: "CANCELLED",
    });
    await participations.requestParticipation(offer.id, owner.id, {
      seatCount: 1,
      termsVersion: offer.termsVersion,
    });
    await expireDueRides(db, new Date(now + 200_000));

    const queued = await db.outboxEvent.findMany({
      where: {
        topic: RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
        aggregateId: { in: [request.id, offer.id, expiringRequest.id] },
      },
    });
    assert.equal(queued.length, 10);
    for (const event of queued) await deliver(event);

    const items = await db.userNotification.findMany({
      where: { contextId: { in: [request.id, offer.id, expiringRequest.id] } },
      select: { recipientUserId: true, type: true, dedupeKey: true },
    });
    assert.equal(items.length, queued.length);
    assert.ok(
      items.some(
        (item) => item.recipientUserId === owner.id && item.type === "RIDE_REQUEST_EXPIRED",
      ),
    );
    assert.equal(
      items.filter(
        (item) =>
          item.recipientUserId === driver.id && item.type === "RIDE_OFFER_PARTICIPATION_CHANGED",
      ).length,
      3,
    );
    assert.ok(items.some((item) => item.dedupeKey.includes(":attempt-1:")));
    assert.ok(items.some((item) => item.dedupeKey.includes(":attempt-2:")));
    assert.ok(
      items.some(
        (item) => item.recipientUserId === otherDriver.id && item.type === "RIDE_RESPONSE_REJECTED",
      ),
    );
    assert.ok(
      items.some(
        (item) =>
          item.recipientUserId === owner.id && item.type === "RIDE_OFFER_PARTICIPATION_CHANGED",
      ),
    );
  } finally {
    await db.outboxEvent.deleteMany({
      where: { aggregateId: { in: [request.id, offer.id, expiringRequest.id] } },
    });
    await db.user.deleteMany({ where: { id: { in: [owner.id, driver.id, otherDriver.id] } } });
  }
});
