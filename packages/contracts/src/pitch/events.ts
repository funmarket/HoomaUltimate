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

/** Emitted once whenever a booking leaves ACTIVE as CANCELLED; Events cancels a linked game from it. */
export const pitchBookingReleasedForPlayEventSchema = z
  .object({
    bookingId: z.string().min(1),
    cancelledAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC = "pitch.booking.released-for-play";

export const PITCH_APPLICATION_REVIEWED_TOPIC = "pitch.application.reviewed";

/** The outcome of one Platform Admin Pitch review; the review note is deliberately not carried. */
export const pitchApplicationReviewedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    placeId: z.string().min(1),
    target: z.enum(["INITIAL_SUGGESTION", "OWNER_REVISION"]),
    decision: z.enum(["APPROVED", "REJECTED"]),
    reviewedAt: z.string().datetime({ offset: true }),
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

export const PITCH_SHARE_TARGET_NOTIFY_TOPIC = "pitch.share-target.notify";

/** Intent to tell the members of one group that a confirmed game was shared with it. */
export const pitchShareTargetNotifySchema = z
  .object({
    shareTargetId: z.string().min(1),
    actorUserId: z.string().min(1),
    targetType: z.enum(["COMMUNITY", "TEAM", "ATHLETES"]),
    targetId: z.string().min(1),
    requestedAt: z.string().datetime({ offset: true }),
    afterUserId: z.string().min(1).optional(),
  })
  .strict();
