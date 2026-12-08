import { z } from "zod";

export const WHISTLE_NOTIFICATION_REQUESTED_TOPIC = "whistle.notification.requested";

// Metadata only. In particular, Whistle bodies must never enter Outbox payloads.
export const whistleNotificationRequestedSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    contextType: z.enum(["RIDE", "USER_DIRECT"]),
    contextId: z.string().min(1),
    whistleId: z.string().min(1),
    createdAt: z.string().datetime(),
  })
  .strict()
  .refine((value) => value.recipientUserId !== value.actorUserId);
