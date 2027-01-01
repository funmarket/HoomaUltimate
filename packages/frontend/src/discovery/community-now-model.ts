import type { FootballFormatInput } from "@hooma/contracts";
import type { GroupPlayBoardMatch } from "@hooma/contracts/events";
import type { PitchBoardBookingCard } from "@hooma/contracts/pitch";

/** Apply to the visible result after exact-link pairing. Source limits belong to each domain. */
export const COMMUNITY_NOW_SLIDE_LIMIT = 12;

type PlayMatch = {
  readonly kind: "PLAY_MATCH";
  readonly title: string;
  readonly venueLabel: string | null;
  readonly timeZone: string | null;
  readonly coverUrl: string | null;
  readonly format: FootballFormatInput | null;
  readonly availability: GroupPlayBoardMatch["availability"] | null;
  readonly joinStatus: GroupPlayBoardMatch["joinStatus"] | null;
};

type PitchRental = {
  readonly kind: "PITCH_RENTAL";
  readonly placeId: string;
  readonly placeName: string;
  readonly fieldName: string;
  readonly endsAt: string | null;
  readonly timeZone: string | null;
  readonly coverUrl: string | null;
  readonly format: string | null;
  readonly state: PitchBoardBookingCard["state"];
  readonly playEventId: string | null;
  readonly proposal: PitchBoardBookingCard["proposal"];
};

type RideNeeded = {
  readonly kind: "RIDE_NEEDED";
  readonly communityId: string;
  readonly communityKind?: "HOOMA" | "ATHLETES";
  readonly destinationLabel: string;
  readonly pickupAreaLabel: string;
  readonly passengerCount: number;
  readonly expiresAt?: string;
};

type RideOffered = {
  readonly kind: "RIDE_OFFERED";
  readonly destinationLabel: string;
  readonly pickupAreaLabel: string;
  readonly availableSeats: number;
};

type VenueMatch = {
  readonly kind: "VENUE_OPEN_MATCH";
  readonly listingId: string;
  readonly title: string;
  readonly placeName: string | null;
  readonly coverUrl: string | null;
  readonly endsAt: string;
  readonly timeZone: string;
  readonly remaining: number;
};
type Schedule = {
  readonly id: string;
  readonly scheduledAt?: string | null;
};

/** Per-domain reads must authorize and narrow their own results before passing them here. */
export type CommunityNowSourceItem = Schedule &
  (
    | (Pick<PlayMatch, "kind" | "title"> & Partial<PlayMatch>)
    | (Pick<PitchRental, "kind" | "placeId" | "placeName" | "fieldName" | "state"> &
        Partial<PitchRental>)
    | RideNeeded
    | RideOffered
    | VenueMatch
  );

type NormalizedSchedule = {
  readonly id: string;
  readonly scheduledAt: string;
  readonly scheduledInstant: number;
};

export type CommunityNowCard = NormalizedSchedule &
  (
    | (PlayMatch & { readonly viewGameHref: string })
    | (PitchRental & { readonly viewPitchHref: string })
    | ((RideNeeded | RideOffered) & { readonly openRideHref: string })
    | (VenueMatch & { readonly viewVenueHref: string })
  );

type PitchCard = Extract<CommunityNowCard, { kind: "PITCH_RENTAL" }>;

export interface CommunityNowSlide {
  readonly id: string;
  readonly card: CommunityNowCard;
  readonly linkedPitch: PitchCard | null;
  readonly scheduledInstant: number;
}

const TYPE_ORDER: Readonly<Record<CommunityNowCard["kind"], number>> = {
  PLAY_MATCH: 0,
  PITCH_RENTAL: 1,
  RIDE_NEEDED: 2,
  RIDE_OFFERED: 3,
  VENUE_OPEN_MATCH: 4,
};

const ISO_INSTANT =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function parseInstant(value: string): number {
  const day = ISO_INSTANT.exec(value)?.[1];
  if (!day) return NaN;

  const instant = Date.parse(value);
  const midnight = new Date(`${day}T00:00:00Z`);
  // Date.parse can roll invalid calendar days into the following month.
  if (
    !Number.isFinite(instant) ||
    !Number.isFinite(midnight.getTime()) ||
    midnight.toISOString().slice(0, 10) !== day
  )
    return NaN;
  return instant;
}

function normalizeCard(item: CommunityNowSourceItem): CommunityNowCard | null {
  if (item.scheduledAt == null) return null;
  const scheduledInstant = parseInstant(item.scheduledAt);
  if (!Number.isFinite(scheduledInstant)) return null;

  const schedule = { id: item.id, scheduledAt: item.scheduledAt, scheduledInstant };
  switch (item.kind) {
    case "PLAY_MATCH":
      return {
        ...schedule,
        kind: item.kind,
        title: item.title,
        venueLabel: item.venueLabel ?? null,
        timeZone: item.timeZone ?? null,
        coverUrl: item.coverUrl ?? null,
        format: item.format ?? null,
        availability: item.availability ?? null,
        joinStatus: item.joinStatus ?? null,
        viewGameHref: `/events/${encodeURIComponent(item.id)}`,
      };
    case "PITCH_RENTAL": {
      const endsAt = item.endsAt ?? null;
      if (endsAt !== null && !(parseInstant(endsAt) > scheduledInstant)) return null;

      return {
        ...schedule,
        kind: item.kind,
        placeId: item.placeId,
        placeName: item.placeName,
        fieldName: item.fieldName,
        endsAt,
        timeZone: item.timeZone ?? null,
        coverUrl: item.coverUrl ?? null,
        format: item.format ?? null,
        state: item.state,
        playEventId: item.playEventId ?? null,
        proposal: item.proposal ?? null,
        viewPitchHref: `/pitch/${encodeURIComponent(item.placeId)}`,
      };
    }
    case "VENUE_OPEN_MATCH":
      if (item.remaining <= 0 || !(parseInstant(item.endsAt) > scheduledInstant)) return null;
      return {
        ...schedule,
        kind: item.kind,
        listingId: item.listingId,
        title: item.title,
        placeName: item.placeName,
        coverUrl: item.coverUrl,
        endsAt: item.endsAt,
        timeZone: item.timeZone,
        remaining: item.remaining,
        viewVenueHref: `/athletes/venues/${encodeURIComponent(item.listingId)}?match=${encodeURIComponent(item.id)}`,
      };
    case "RIDE_OFFERED":
      return {
        ...schedule,
        kind: item.kind,
        destinationLabel: item.destinationLabel,
        pickupAreaLabel: item.pickupAreaLabel,
        availableSeats: item.availableSeats,
        openRideHref: `/rides/offers/${encodeURIComponent(item.id)}`,
      };
    case "RIDE_NEEDED":
      return {
        ...schedule,
        kind: item.kind,
        communityId: item.communityId,
        destinationLabel: item.destinationLabel,
        pickupAreaLabel: item.pickupAreaLabel,
        passengerCount: item.passengerCount,
        ...(item.expiresAt ? { expiresAt: item.expiresAt } : {}),
        openRideHref: `/rides/requests/${encodeURIComponent(item.id)}?community=${encodeURIComponent(item.communityId)}${item.communityKind === "ATHLETES" ? "&kind=ATHLETES" : ""}`,
      };
  }
}

/** Normalize supplied reads without applying a cutoff or reinterpreting domain eligibility. */
export function normalizeCommunityNowCards(
  items: readonly CommunityNowSourceItem[],
): CommunityNowCard[] {
  const cards: CommunityNowCard[] = [];
  for (const item of items) {
    const card = normalizeCard(item);
    if (card) cards.push(card);
  }

  return cards.sort(
    (left, right) =>
      left.scheduledInstant - right.scheduledInstant || compareCardIdentity(left, right),
  );
}

function compareCardIdentity(left: CommunityNowCard, right: CommunityNowCard): number {
  const byType = TYPE_ORDER[left.kind] - TYPE_ORDER[right.kind];
  if (byType || left.id === right.id) return byType;
  return left.id < right.id ? -1 : 1;
}

/** Pair authorized results before applying the display limit. A failed Play read cannot supply a pairing. */
export function buildCommunityNowSlides(
  cards: readonly CommunityNowCard[],
  canPairPlay: boolean,
): CommunityNowSlide[] {
  const pairs = new Map<string, PitchCard>();
  const pairedPitchIds = new Set<string>();
  if (canPairPlay) {
    const games = new Set(cards.filter((card) => card.kind === "PLAY_MATCH").map(({ id }) => id));
    for (const card of cards) {
      if (
        card.kind === "PITCH_RENTAL" &&
        card.playEventId &&
        games.has(card.playEventId) &&
        !pairs.has(card.playEventId)
      ) {
        pairs.set(card.playEventId, card);
        pairedPitchIds.add(card.id);
      }
    }
  }

  const slides: CommunityNowSlide[] = [];
  for (const card of cards) {
    if (card.kind === "PITCH_RENTAL" && pairedPitchIds.has(card.id)) continue;
    const linkedPitch = card.kind === "PLAY_MATCH" ? (pairs.get(card.id) ?? null) : null;
    slides.push({
      id: JSON.stringify([card.kind, card.id]),
      card,
      linkedPitch,
      scheduledInstant: linkedPitch
        ? Math.min(card.scheduledInstant, linkedPitch.scheduledInstant)
        : card.scheduledInstant,
    });
  }

  return slides
    .sort(
      (left, right) =>
        left.scheduledInstant - right.scheduledInstant ||
        compareCardIdentity(left.card, right.card),
    )
    .slice(0, COMMUNITY_NOW_SLIDE_LIMIT);
}

export { selectNowSlide as selectCommunityNowSlide } from "./now-rail-selection";
