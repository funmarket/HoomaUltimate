import { z } from "zod";

export const WHISTLE_NOTIFICATION_REQUESTED_TOPIC = "whistle.notification.requested";

// Metadata only. In particular, Whistle bodies must never enter Outbox payloads.
export const whistleNotificationRequestedSchema = z
  .object({
    recipientUserId: z.string().min(1).optional(),
    actorUserId: z.string().min(1),
    contextType: z.enum(["RIDE", "USER_DIRECT", "RIDE_REQUEST_RESPONSE", "VENUE_BOOKING"]),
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
  category: z.enum(["drive", "play", "watch", "community", "athletes", "direct"]).optional(),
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

// Wire identity is independent of locale; the Redis fallback is readable by old clients.
export const HOOMA_G_PRESETS = [
  "goal",
  "miss",
  "easy",
  "pass",
  "respect",
  "how",
  "go",
  "no",
  "calm",
  "sorry",
  "save",
  "kiss",
  "queen",
  "watch",
  "heart_eyes",
  "wink",
  "cool",
  "laugh",
  "thumbs",
  "mind_blown",
  "var_check",
  "catch",
  "shush",
  "cooked",
  "angry",
  "close_call",
  "relief",
  "star",
  "waiting",
  "party",
  "hug",
  "freezing",
  "thinking",
] as const;
export const hoomaGPresetSchema = z.enum(HOOMA_G_PRESETS);
export type HoomaGPreset = z.infer<typeof hoomaGPresetSchema>;

export const HOOMA_G_ENGLISH = {
  goal: "Golazo!",
  miss: "Missed it",
  easy: "Too easy",
  pass: "Nice pass",
  respect: "Respect",
  how: "How?!",
  go: "Let’s go",
  no: "Not today",
  calm: "Stay calm",
  sorry: "My bad",
  save: "What a save!",
  kiss: "Much love!",
  queen: "Queen of the pitch!",
  watch: "Watch me!",
  heart_eyes: "Love it!",
  wink: "You know it!",
  cool: "Ice cold!",
  laugh: "I'm dying!",
  thumbs: "Perfect!",
  mind_blown: "Mind blown!",
  var_check: "VAR check!",
  catch: "Catch me!",
  shush: "Keep it quiet!",
  cooked: "I'm cooked!",
  angry: "Not cool!",
  close_call: "That was close!",
  relief: "What a relief!",
  star: "You're a star!",
  waiting: "Still waiting…",
  party: "Let's celebrate!",
  hug: "Got your back!",
  freezing: "I'm freezing!",
  thinking: "Let me think!",
} satisfies Record<HoomaGPreset, string>;

export type WhistleDraft = string | { readonly hoomaG: HoomaGPreset };
export function whistleSendPayload(draft: WhistleDraft) {
  return typeof draft === "string" ? { body: draft } : draft;
}

export const whistleSendSchema = z.union([
  z.object({
    body: z.string().min(1),
    hoomaG: z.never().optional(),
    notificationId: z.string().min(1).max(128).optional(),
  }),
  z.object({
    hoomaG: hoomaGPresetSchema,
    body: z.never().optional(),
    notificationId: z.string().min(1).max(128).optional(),
  }),
]);
