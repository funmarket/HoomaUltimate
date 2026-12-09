import { z } from "zod";

export const pitchBookingPaymentConfirmedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    confirmedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const pitchBookingCreatedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const pitchBookingConfirmedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    confirmedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const pitchBookingCancelledEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    cancelledBy: z.enum(["CUSTOMER", "OWNER"]),
    cancelledAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC = "pitch.booking.payment-confirmed";

export const pitchBookingNoShowEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    recordedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const PITCH_BOOKING_CREATED_TOPIC = "pitch.booking.created";

export const PITCH_BOOKING_CONFIRMED_TOPIC = "pitch.booking.confirmed";

export const PITCH_BOOKING_CANCELLED_TOPIC = "pitch.booking.cancelled";

export const PITCH_BOOKING_NO_SHOW_TOPIC = "pitch.booking.no-show";

export const PITCH_SLOT_RELEASED_TOPIC = "pitch.slot.released";

export const pitchSlotReleasedEventSchema = z
  .object({
    resourceId: z.string().min(1),
    placeId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    availableAt: z.string().datetime({ offset: true }),
    afterWatchId: z.string().min(1).optional(),
  })
  .strict();
