import { z } from "zod";

export const pitchBookingPaymentConfirmedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    confirmedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const pitchBookingCashExpiredEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    bookingId: z.string().min(1),
    expiredAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC = "pitch.booking.payment-confirmed";

export const PITCH_BOOKING_CASH_EXPIRED_TOPIC = "pitch.booking.cash-expired";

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
