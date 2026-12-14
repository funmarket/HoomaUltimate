import { rideLifecycleNotificationSchema } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

async function isAuthorizedRideNotice(
  database: PrismaClient,
  event: ReturnType<typeof rideLifecycleNotificationSchema.parse>,
): Promise<boolean> {
  if (event.actorUserId === event.recipientUserId) return false;

  if (event.responseId) {
    const response = await database.rideRequestDriverResponse.findFirst({
      where: { id: event.responseId, rideRequestId: event.contextId },
      select: {
        driverUserId: true,
        status: true,
        rideRequest: { select: { requesterUserId: true, status: true } },
      },
    });
    if (!response || !event.actorUserId) return false;
    if (event.type === "RIDE_RESPONSE_RECEIVED") {
      return (
        response.status === "OFFERED" &&
        response.rideRequest.requesterUserId === event.recipientUserId &&
        response.driverUserId === event.actorUserId
      );
    }
    const expectedStatus =
      event.type === "RIDE_DRIVER_SELECTED"
        ? "ACCEPTED"
        : event.type === "RIDE_RESPONSE_REJECTED"
          ? "REJECTED"
          : null;
    return (
      expectedStatus !== null &&
      response.status === expectedStatus &&
      (event.type !== "RIDE_DRIVER_SELECTED" || response.rideRequest.status === "MATCHED") &&
      response.driverUserId === event.recipientUserId &&
      response.rideRequest.requesterUserId === event.actorUserId
    );
  }

  if (event.type === "RIDE_OFFER_PARTICIPATION_CHANGED") {
    if (!event.participationId || !event.attemptNumber || !event.actorUserId) return false;
    const participation = await database.rideParticipation.findFirst({
      where: {
        id: event.participationId,
        rideOfferId: event.contextId,
        OR: [
          { attemptNumber: event.attemptNumber, passengerUserId: event.recipientUserId },
          {
            attempts: {
              some: {
                attemptNumber: event.attemptNumber,
                passengerUserId: event.recipientUserId,
              },
            },
          },
        ],
      },
      select: {
        passengerUserId: true,
        rideOffer: { select: { driverUserId: true } },
      },
    });
    return Boolean(
      participation &&
      ((participation.passengerUserId === event.recipientUserId &&
        participation.rideOffer.driverUserId === event.actorUserId) ||
        (participation.passengerUserId === event.actorUserId &&
          participation.rideOffer.driverUserId === event.recipientUserId)),
    );
  }

  if (event.contextType !== "RIDE_REQUEST_RESPONSE") return false;
  const request = await database.rideRequest.findUnique({
    where: { id: event.contextId },
    select: {
      requesterUserId: true,
      status: true,
      driverResponses: { select: { driverUserId: true, status: true } },
    },
  });
  if (!request) return false;
  const expectedStatus =
    event.type === "RIDE_REQUEST_FULFILLED"
      ? "COMPLETED"
      : event.type === "RIDE_REQUEST_CANCELLED"
        ? "CANCELLED"
        : event.type === "RIDE_REQUEST_EXPIRED"
          ? "EXPIRED"
          : null;
  if (!expectedStatus || request.status !== expectedStatus) return false;
  if (event.type === "RIDE_REQUEST_EXPIRED")
    return event.actorUserId === null && event.recipientUserId === request.requesterUserId;
  const allowedDrivers = request.driverResponses.filter((response) =>
    event.type === "RIDE_REQUEST_CANCELLED"
      ? response.status === "OFFERED" || response.status === "ACCEPTED"
      : response.status === "ACCEPTED",
  );
  const requestPeople = new Set([
    request.requesterUserId,
    ...allowedDrivers.map((response) => response.driverUserId),
  ]);
  return (
    requestPeople.has(event.recipientUserId) &&
    event.actorUserId !== null &&
    requestPeople.has(event.actorUserId)
  );
}

/**
 * Deliver Ride's metadata-only lifecycle intent through the shared notification table.
 * The event carries no message, coordinates, or secret; recipient eligibility is rechecked
 * against the canonical Request/Offer participation before the durable row is written.
 */
export function createRideLifecycleNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (outboxEvent) => {
    const parsed = rideLifecycleNotificationSchema.safeParse(outboxEvent.payload);
    if (!parsed.success) throw new Error("Invalid Ride lifecycle notification intent");
    const event = parsed.data;
    if (!(await isAuthorizedRideNotice(database, event))) return;

    const attemptKey = event.attemptNumber ? `:attempt-${event.attemptNumber}` : "";
    const dedupeKey = `ride-lifecycle:${event.transitionId}${attemptKey}:${event.recipientUserId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        type: event.type,
        recipientUserId: event.recipientUserId,
        actorUserId: event.actorUserId,
        contextType: event.contextType,
        contextId: event.contextId,
        createdAt: new Date(event.occurredAt),
        dedupeKey,
      },
      // Keep the original readAt and creation time on delivery retries.
      update: {},
    });
  };
}
