import type { FootballFormatInput } from "@hooma/contracts";
import type { OpenPlayCalendar } from "@hooma/contracts/events";
import type { PublicEvent, PublicEventPage } from "@hooma/contracts/events";
import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type {
  PlayEventInviteInput,
  PlayPlayerAvailabilityInput,
  PlayTeamOfferInput,
} from "@hooma/contracts/play";
import { HoomaApiError, isSignedOut, request, requestOrGuest, type HoomaTransport } from "../http";

export type PublicPlayPlayerListing = {
  id: string;
  lookingForGame: boolean;
  lookingForTeam: boolean;
  updatedAt: string;
  attendance: { recorded: number; attended: number; rate: number | null };
  /** An active Pitch no-show warning; a separate Pitch-owned signal, never part of the attendance rate. */
  pitchYellowCard: boolean;
  presentation: {
    username: string;
    displayName: string;
    photoUrl: string | null;
    bio: string | null;
  } | null;
};

export type MyPlayPlayerListing = {
  id: string;
  isPublished: boolean;
  lookingForGame: boolean;
  lookingForTeam: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PlayActionState = {
  teamOffers: { offerId: string; teamId: string; listingId: string }[];
  eventInvites: { inviteId: string; eventId: string; listingId: string }[];
};

export type ManagedPlayEvent = {
  id: string;
  title: string;
  startsAt: string;
};

export type OpenPlayMatchQuery = {
  placeId?: string;
  availableOnly?: boolean;
  cursor?: string;
  limit?: number;
  format?: FootballFormatInput;
  community?: string;
  from?: string;
  to?: string;
  location?: boolean;
  organiser?: boolean;
};

function openMatchesQuery(query: OpenPlayMatchQuery): string {
  const params = new URLSearchParams({ limit: String(query.limit ?? 50) });
  if (query.availableOnly) params.set("available", "1");
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.format) params.set("format", query.format);
  if (query.community) params.set("community", query.community);
  if (query.placeId) params.set("placeId", query.placeId);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.organiser) params.set("organiser", "1");
  if (query.location) params.set("location", "1");
  return params.toString();
}

export function createPlayApi(transport: HoomaTransport) {
  return {
    publicPlayerListings: () =>
      request<{ items: PublicPlayPlayerListing[] }>(
        transport,
        "/api/public/v1/play/player-listings?limit=30",
      ),
    openMatches: (query: OpenPlayMatchQuery = {}) =>
      requestOrGuest<PublicEventPage>(
        transport,
        `/api/v1/play/open-matches?${openMatchesQuery(query)}`,
        `/api/public/v1/play/open-matches?${openMatchesQuery(query)}`,
      ),
    openMatchCalendar: (availableOnly: boolean) => {
      const path = `play/open-matches/calendar${availableOnly ? "?available=1" : ""}`;
      return requestOrGuest<OpenPlayCalendar>(
        transport,
        `/api/v1/${path}`,
        `/api/public/v1/${path}`,
      );
    },
    matchDetail: async (eventId: string) => {
      try {
        return await request<PublicEvent>(
          transport,
          `/api/v1/play/matches/${encodeURIComponent(eventId)}`,
        );
      } catch (signedOut) {
        if (!isSignedOut(signedOut)) throw signedOut;
        return request<PublicEvent>(
          transport,
          `/api/public/v1/play/matches/${encodeURIComponent(eventId)}`,
        ).catch((reason) => {
          // Not an open game: an invited player may only need to sign in, so ask for that instead.
          throw reason instanceof HoomaApiError && reason.status === 404 ? signedOut : reason;
        });
      }
    },
    myPlayerListing: () =>
      request<MyPlayPlayerListing | null>(transport, "/api/v1/play/player-listing"),
    /** Teammates, coaches and managers of the organiser's Teams and recent Play players; no community needed. */
    refereeCandidates: (signal?: AbortSignal) =>
      request<{ items: MatchRefereeCandidate[] }>(transport, "/api/v1/play/referee-candidates", {
        signal: signal ?? null,
      }),
    /** Sets only the given fields: publication and each intention are independent. */
    setPlayerAvailability: (input: PlayPlayerAvailabilityInput) =>
      request<MyPlayPlayerListing>(transport, "/api/v1/play/player-listing", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    actionState: () => request<PlayActionState>(transport, "/api/v1/play/player-actions"),
    managedEvents: () => request<ManagedPlayEvent[]>(transport, "/api/v1/play/managed-events"),
    mineEvents: (cursor?: string | null) =>
      request<{ items: PublicEvent[]; nextCursor: string | null }>(
        transport,
        `/api/v1/play/managed-events?view=mine${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      ),
    sendTeamOffer: (listingId: string, input: PlayTeamOfferInput) =>
      request(
        transport,
        `/api/v1/play/player-listings/${encodeURIComponent(listingId)}/team-offer`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    sendEventInvite: (listingId: string, input: PlayEventInviteInput) =>
      request(
        transport,
        `/api/v1/play/player-listings/${encodeURIComponent(listingId)}/event-invite`,
        { method: "POST", body: JSON.stringify(input) },
      ),
  };
}
