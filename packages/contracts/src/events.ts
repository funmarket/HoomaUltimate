import { z } from "zod";
import { locationReverseInputSchema } from "./geolocation.js";
import type { GeographicCoordinates } from "./geolocation/coordinates.js";

export const eventDirectionsInputSchema = z.object({ origin: locationReverseInputSchema }).strict();

export type EventDirectionsVenue = {
  readonly coordinates: GeographicCoordinates;
  readonly label: string;
  readonly address: string;
  readonly routingAvailable: boolean;
};

export const WATCH_CULTURAL_POSTER_RECONCILE_TOPIC = "event.watch-cultural-poster.reconcile";
export const WATCH_MATCH_LOGO_RECONCILE_TOPIC = "event.watch-match-logo.reconcile";

export const watchMatchLogoCleanupPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1),
    slot: z.enum(["teamOne", "teamTwo"]),
    mediaId: z.string().trim().min(1),
    objectKey: z.string().trim().min(1),
  })
  .strict();

export const watchCulturalPosterCleanupPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1),
    mediaId: z.string().trim().min(1),
    objectKey: z.string().trim().min(1),
  })
  .strict();

export type PublicEventStatus = "PUBLISHED" | "CANCELLED" | "COMPLETED";

export type PublicEventPublisherAuthority = "VERIFIED_PLACE_OWNER" | "COMMUNITY_PUBLISHER" | null;
export type PublicPlayEventVisibility = "OPEN" | "PRIVATE";

export type PublicEventPlace = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly address: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly imageUrl: string | null;
  readonly category: string | null;
};

export type PublicEventPlayDetails = {
  readonly eventId: string;
  readonly pitchType: string;
  readonly skillLevel: string;
  readonly format: string;
  readonly visibility: PublicPlayEventVisibility;
};

export type PublicWatchMatchDetails = {
  readonly eventId: string;
  readonly kind: "MATCH";
  readonly teamOneName: string;
  readonly teamOneLogoUrl: string | null;
  readonly teamTwoName: string;
  readonly teamTwoLogoUrl: string | null;
};

export type PublicWatchCulturalDetails = {
  readonly kind: "CULTURAL";
  readonly culturalCategory:
    "MUSIC" | "CONCERT" | "COMEDY" | "ART" | "SCREENING" | "FOOD" | "COMMUNITY" | "OTHER";
  readonly imageUrl: string | null;
};

export type PublicEvent = {
  readonly id: string;
  readonly communityId: string | null;
  readonly placeId: string | null;
  readonly type: "PLAY" | "WATCH";
  readonly status: PublicEventStatus;
  readonly title: string;
  readonly description: string | null;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly timezone: string;
  readonly venueName: string | null;
  readonly address: string | null;
  readonly capacity: number | null;
  readonly waitlistEnabled: boolean;
  readonly entryFeeMinor: string;
  readonly currency: string;
  readonly community: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly place: PublicEventPlace | null;
  readonly publisherAuthority: PublicEventPublisherAuthority;
  readonly playDetails: PublicEventPlayDetails | null;
  readonly watchDetails: PublicWatchMatchDetails | PublicWatchCulturalDetails | null;
  readonly _count: { readonly rsvps: number; readonly checkIns: number };
};

export type PublicEventPage = {
  readonly items: PublicEvent[];
  readonly nextCursor: string | null;
};
