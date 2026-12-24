import { z } from "zod";
import { pitchSharedBookingSchema, pitchSharedBookingStateSchema } from "./shares.js";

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

export const pitchProposalRsvpStatusSchema = z.enum(["GOING", "MAYBE", "NOT_GOING"]);
export type PitchProposalRsvpStatus = z.infer<typeof pitchProposalRsvpStatusSchema>;
export const pitchProposalRsvpInputSchema = z
  .object({ status: pitchProposalRsvpStatusSchema })
  .strict();

/** Athletes only: members answer here until a Founder promotes the proposal to the Calendar. */
export const pitchProposalSchema = z
  .object({
    counts: z
      .object({
        going: z.number().int().nonnegative(),
        maybe: z.number().int().nonnegative(),
        notGoing: z.number().int().nonnegative(),
      })
      .strict(),
    myStatus: pitchProposalRsvpStatusSchema.nullable(),
    promotedEntryId: z.string().nullable(),
    canPromote: z.boolean(),
  })
  .strict();
export type PitchProposal = z.infer<typeof pitchProposalSchema>;

export const pitchProposalPromotedSchema = z.object({ entryId: z.string().min(1) }).strict();
export type PitchProposalPromoted = z.infer<typeof pitchProposalPromotedSchema>;

/**
 * A reservation card shown to the members of a group it was shared with. It carries the same
 * narrow facts as the public share preview plus the game opened on it and who shared it; never the
 * callback phone, price, payment or booking id.
 */
export const pitchGroupBookingCardSchema = pitchSharedBookingSchema
  .extend({
    cardId: z.string().min(1),
    pinned: z.boolean(),
    proposal: pitchProposalSchema.nullable(),
    sharedBy: z.object({ username: z.string(), displayName: z.string() }).strict(),
  })
  .strict();
export type PitchGroupBookingCard = z.infer<typeof pitchGroupBookingCardSchema>;

export const pitchGroupBookingCardsSchema = z
  .object({
    items: z.array(pitchGroupBookingCardSchema).max(50),
    /** Whether the reader may pin cards on this group page (Team coaches only). */
    canPin: z.boolean(),
  })
  .strict();
export type PitchGroupBookingCards = z.infer<typeof pitchGroupBookingCardsSchema>;

export const pitchBoardTargetTypeSchema = pitchShareTargetTypeSchema.exclude(["TEAM"]);
export type PitchBoardTargetType = z.infer<typeof pitchBoardTargetTypeSchema>;
export const pitchGroupReadViewSchema = z.literal("board").optional();

const pitchBoardBookingCardSchema = pitchGroupBookingCardSchema
  .omit({ sharedBy: true, canJoin: true, pinned: true, city: true })
  .extend({
    state: pitchSharedBookingStateSchema.extract(["CONFIRMED", "AWAITING_CONFIRMATION"]),
    coverUrl: z.string().nullable(),
  })
  .strict();

export type PitchBoardBookingCard = z.infer<typeof pitchBoardBookingCardSchema>;
export const pitchBoardBookingCardsSchema = z
  .object({ items: z.array(pitchBoardBookingCardSchema).max(50) })
  .strict();
export type PitchBoardBookingCards = z.infer<typeof pitchBoardBookingCardsSchema>;
