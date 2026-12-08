import { z } from "zod";

export const MODERATION_NOTIFICATION_REQUESTED_TOPIC = "moderation.notification.requested";

export const moderationNotificationTypeSchema = z.enum([
  "MODERATION_YELLOW_CARD",
  "MODERATION_SECOND_YELLOW_CARD",
  "MODERATION_RED_CARD_BAN",
  "MODERATION_TEMPORARY_BAN",
  "MODERATION_READ_ONLY",
  "MODERATION_ACCOUNT_DISABLED",
  "MODERATION_SANCTION_CLEARED",
]);

export type ModerationNotificationType = z.infer<typeof moderationNotificationTypeSchema>;
export type ModerationSanctionActionType =
  "YELLOW_CARD_WARNING" | "RED_CARD_BAN" | "TEMPORARY_BAN" | "READ_ONLY" | "ACCOUNT_DISABLED";

export function moderationNotificationType(
  actionType: ModerationSanctionActionType,
  strikeNumber: number | null,
): ModerationNotificationType {
  if (actionType === "YELLOW_CARD_WARNING") {
    return strikeNumber === 2 ? "MODERATION_SECOND_YELLOW_CARD" : "MODERATION_YELLOW_CARD";
  }
  if (actionType === "RED_CARD_BAN") return "MODERATION_RED_CARD_BAN";
  if (actionType === "TEMPORARY_BAN") return "MODERATION_TEMPORARY_BAN";
  if (actionType === "READ_ONLY") return "MODERATION_READ_ONLY";
  return "MODERATION_ACCOUNT_DISABLED";
}

export const moderationNotificationRequestedSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    type: moderationNotificationTypeSchema,
    sanctionId: z.string().min(1),
    expiresAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();
