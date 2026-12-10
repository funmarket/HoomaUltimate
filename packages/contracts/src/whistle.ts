import { z } from "zod";

export const WHISTLE_NOTIFICATION_REQUESTED_TOPIC = "whistle.notification.requested";

// Metadata only. In particular, Whistle bodies must never enter Outbox payloads.
export const whistleNotificationRequestedSchema = z
  .object({
    recipientUserId: z.string().min(1).optional(),
    actorUserId: z.string().min(1),
    contextType: z.enum(["RIDE", "USER_DIRECT", "RIDE_REQUEST_RESPONSE"]),
    contextId: z.string().min(1),
    whistleId: z.string().min(1),
    createdAt: z.string().datetime(),
    publicParticipants: z.literal(true).optional(),
    afterUserId: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((value) =>
    value.publicParticipants
      ? value.contextType === "RIDE" && value.recipientUserId === undefined
      : Boolean(value.recipientUserId) &&
        value.recipientUserId !== value.actorUserId &&
        value.afterUserId === undefined,
  );

/** A recipient may resolve this action only through the authenticated notification endpoint. */
export const whistleNotificationActionSchema = z.object({
  kind: z.literal("OPEN_WHISTLE"),
  expiresAt: z.string().datetime(),
  conversation: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("USER_DIRECT"), username: z.string().min(1) }),
    z.object({
      kind: z.enum(["RIDE", "RIDE_REQUEST_RESPONSE"]),
      contextId: z.string().min(1),
    }),
  ]),
});

export type WhistleNotificationAction = z.infer<typeof whistleNotificationActionSchema>;

export const whistleBoardQuerySchema = z.object({
  category: z
    .enum(["drive", "play", "watch", "community", "athletes", "direct", "gamer"])
    .optional(),
  search: z.string().trim().max(100).optional(),
  cursor: z.string().min(1).max(512).optional(),
});

export type WhistleBoardQuery = z.infer<typeof whistleBoardQuerySchema>;
export type WhistleBoardCategory = NonNullable<WhistleBoardQuery["category"]>;
export type WhistleBoardPage = {
  readonly items: readonly {
    readonly activityId: string;
    readonly category: WhistleBoardCategory;
    readonly label: string;
    readonly latestAt: string;
    readonly expiresAt: string;
    readonly canReply: boolean;
    readonly unreadNotices?: number;
  }[];
  readonly nextCursor: string | null;
};
