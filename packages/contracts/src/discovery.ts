import { z } from "zod";

export const discoverySourceDomainSchema = z.enum([
  "EVENTS",
  "TEAMS",
  "GAMERS",
  "RIDES",
  "PITCH",
  "REQUESTS",
  "GEAR_UP",
  "DONATIONS",
  "FUNDME",
  "PLACES",
  "ARENA",
]);

export const discoveryActivityTypeSchema = z.enum([
  "PLAY_EVENT",
  "WATCH_EVENT",
  "TEAM_GAME",
  "GAMER_MATCH_READY",
  "RIDE_OFFERED",
  "RIDE_NEEDED",
  "PITCH_RENTAL",
  "HELP_REQUEST",
  "GEAR_UP_PRODUCT",
  "DONATION_OFFER",
  "FUNDRAISER",
  "PLACE_LISTING",
  "ARENA_CHALLENGE",
]);

export const discoveryUrgencySchema = z.enum([
  "LIVE_NOW",
  "JUST_STARTED",
  "ACTIVE",
  "STARTING_SOON",
  "ENDING_SOON",
  "FINAL_MINUTES",
  "UPCOMING",
]);

export const discoveryContextSchema = z.object({
  communityId: z.string().min(1).nullable(),
  communityName: z.string().min(1).nullable(),
  city: z.string().min(1).nullable(),
  houma: z.string().min(1).nullable(),
});

export const discoveryPublicVenueSchema = z.object({
  name: z.string().min(1),
  coverUrl: z.string().min(1).nullable(),
  point: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .nullable(),
});

export const discoveryNowItemSchema = z.object({
  id: z.string().min(1),
  sourceDomain: discoverySourceDomainSchema,
  activityType: discoveryActivityTypeSchema,
  sourceId: z.string().min(1),
  href: z.string().startsWith("/"),
  title: z.string().min(1),
  summary: z.string().nullable(),
  sourceLabel: z.string().min(1),
  urgency: discoveryUrgencySchema,
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  occurredAt: z.string().datetime().nullable(),
  context: discoveryContextSchema,
  displayUntil: z.string().datetime().optional(),
  publicVenue: discoveryPublicVenueSchema.nullable().optional(),
  coverUrl: z.string().min(1).nullable().optional(),
  coverDeliveryPath: z.string().startsWith("/api/").optional(),
  fact: z
    .object({
      kind: z.enum(["SEATS", "PASSENGERS", "QUANTITY"]),
      count: z.number().int().nonnegative(),
    })
    .optional(),
  timeZone: z.string().nullable().optional(),
});

export const discoveryNowResponseSchema = z.object({
  generatedAt: z.string().datetime(),
  refreshAfterSeconds: z.number().int().min(10).max(300),
  items: z.array(discoveryNowItemSchema),
  partial: z.boolean().optional(),
});

export type DiscoverySourceDomain = z.infer<typeof discoverySourceDomainSchema>;
export type DiscoveryActivityType = z.infer<typeof discoveryActivityTypeSchema>;
export type DiscoveryUrgency = z.infer<typeof discoveryUrgencySchema>;
export type DiscoveryContext = z.infer<typeof discoveryContextSchema>;
export type DiscoveryNowItem = z.infer<typeof discoveryNowItemSchema>;
export type DiscoveryNowResponse = z.infer<typeof discoveryNowResponseSchema>;

export type DiscoveryPublicVenue = z.infer<typeof discoveryPublicVenueSchema>;

export const homeNowRailOrder = ["MATCHDAY", "HOOMA RIDE", "HOOMA NOW"] as const;
export type HomeNowRail = (typeof homeNowRailOrder)[number];

/** One category per discovery card, shared by server pagination and Home presentation. */
export function homeNowRailFor(type: DiscoveryActivityType): HomeNowRail {
  switch (type) {
    case "PLAY_EVENT":
    case "TEAM_GAME":
    case "PITCH_RENTAL":
      return "MATCHDAY";
    case "RIDE_OFFERED":
    case "RIDE_NEEDED":
      return "HOOMA RIDE";
    default:
      return "HOOMA NOW";
  }
}
