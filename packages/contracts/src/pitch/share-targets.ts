import { z } from "zod";
import { pitchSharedBookingSchema } from "./shares.js";

export const pitchShareTargetTypeSchema = z.enum(["COMMUNITY", "TEAM", "ATHLETES"]);
export type PitchShareTargetType = z.infer<typeof pitchShareTargetTypeSchema>;

export const pitchShareTargetSchema = z
  .object({ targetType: pitchShareTargetTypeSchema, targetId: z.string().min(1).max(64) })
  .strict();
export type PitchShareTarget = z.infer<typeof pitchShareTargetSchema>;

export const pitchBookingShareTargetsSchema = z
  .object({ targets: z.array(pitchShareTargetSchema).max(100) })
  .strict();
export type PitchBookingShareTargets = z.infer<typeof pitchBookingShareTargetsSchema>;

/**
 * A reservation card shown to the members of a group it was shared with. It carries the same
 * narrow facts as the public share preview plus the game opened on it and who shared it; never the
 * callback phone, price, payment or booking id.
 */
export const pitchGroupBookingCardSchema = pitchSharedBookingSchema
  .extend({
    cardId: z.string().min(1),
    playEventId: z.string().nullable(),
    sharedBy: z.object({ username: z.string(), displayName: z.string() }).strict(),
  })
  .strict();
export type PitchGroupBookingCard = z.infer<typeof pitchGroupBookingCardSchema>;

export const pitchGroupBookingCardsSchema = z
  .object({ items: z.array(pitchGroupBookingCardSchema).max(50) })
  .strict();
export type PitchGroupBookingCards = z.infer<typeof pitchGroupBookingCardsSchema>;
