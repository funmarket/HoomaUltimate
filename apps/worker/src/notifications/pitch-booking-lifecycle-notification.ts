import {
  pitchBookingCancelledEventSchema,
  pitchBookingConfirmedEventSchema,
  pitchBookingCreatedEventSchema,
  pitchBookingNoShowEventSchema,
} from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

type LifecycleType =
  | "PITCH_BOOKING_CREATED"
  | "PITCH_BOOKING_CONFIRMED"
  | "PITCH_BOOKING_CANCELLED"
  | "PITCH_BOOKING_NO_SHOW";

async function notify(
  database: PrismaClient,
  input: {
    readonly type: LifecycleType;
    readonly recipientUserId: string;
    readonly actorUserId: string;
    readonly bookingId: string;
    readonly at: string;
  },
): Promise<void> {
  const dedupeKey = `pitch-booking-${input.type.toLowerCase()}:${input.bookingId}:${input.recipientUserId}`;
  await database.userNotification.upsert({
    where: { dedupeKey },
    create: {
      recipientUserId: input.recipientUserId,
      actorUserId: input.actorUserId,
      type: input.type,
      contextType: "PITCH_BOOKING",
      contextId: input.bookingId,
      dedupeKey,
      createdAt: new Date(input.at),
    },
    update: {},
  });
}

export function createPitchBookingCreatedNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingCreatedEventSchema.parse(event.payload);
    await notify(database, { ...payload, type: "PITCH_BOOKING_CREATED", at: payload.createdAt });
  };
}

export function createPitchBookingConfirmedNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingConfirmedEventSchema.parse(event.payload);
    await notify(database, {
      ...payload,
      type: "PITCH_BOOKING_CONFIRMED",
      at: payload.confirmedAt,
    });
  };
}

export function createPitchBookingCancelledNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingCancelledEventSchema.parse(event.payload);
    await notify(database, {
      ...payload,
      type: "PITCH_BOOKING_CANCELLED",
      at: payload.cancelledAt,
    });
  };
}

export function createPitchBookingNoShowNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const payload = pitchBookingNoShowEventSchema.parse(event.payload);
    await notify(database, { ...payload, type: "PITCH_BOOKING_NO_SHOW", at: payload.recordedAt });
  };
}
