import { z } from "zod";

/** Created once for the booker; the raw token is never stored (only its hash). */
export const pitchBookingShareCreatedSchema = z
  .object({
    token: z.string().min(32).max(64),
    path: z.string().startsWith("/pitch/shared/"),
  })
  .strict();
export type PitchBookingShareCreated = z.infer<typeof pitchBookingShareCreatedSchema>;

export const pitchSharedBookingStateSchema = z.enum([
  "AWAITING_CONFIRMATION",
  "CONFIRMED",
  "CANCELLED",
  "COMPLETED",
]);

/**
 * What a recipient may see. Deliberately excludes the callback phone, price, payment, customer
 * identity, booking id and owner details.
 */
export const pitchSharedBookingSchema = z
  .object({
    state: pitchSharedBookingStateSchema,
    canJoin: z.boolean(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    timeZone: z.string().nullable(),
    placeId: z.string(),
    placeName: z.string(),
    city: z.string().nullable(),
    fieldName: z.string(),
    format: z.string(),
    /** The open Play game on this reservation, if any. Joining still needs sign-in. */
    playEventId: z.string().nullable(),
  })
  .strict();
export type PitchSharedBooking = z.infer<typeof pitchSharedBookingSchema>;

export const pitchShareStatusSchema = z.object({ active: z.boolean() }).strict();
export type PitchShareStatus = z.infer<typeof pitchShareStatusSchema>;
