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

/** A recipient may resolve this action only through the authenticated notification endpoint. */
export type WhistleNotificationAction = {
  readonly kind: "OPEN_WHISTLE";
  readonly expiresAt: string;
  readonly conversation:
    | { readonly kind: "USER_DIRECT"; readonly username: string }
    | { readonly kind: "RIDE"; readonly contextId: string };
};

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
