import type {
  VenueAvailabilityDaysQuery,
  VenueAvailabilityDaysResult,
  VenueAvailabilityQuery,
  VenueAvailabilityResult,
  VenueBookingDetailResult,
  VenueBookingInput,
  VenueBookingRequestInput,
  VenueExtensionPreviewInput,
  VenueExtensionPreview,
  VenueBookingRequestUpdate,
  VenueBookingQuery,
  VenueBookingResult,
  VenueBookingsResult,
  VenueBookingUpdate,
  VenueBrowseQuery,
  VenueBrowseResult,
  VenueListing,
  VenueKind,
  VenueListingCreate,
  VenuePlaceResourcesResult,
  VenueHostDecision,
  VenueHostRequestResult,
  VenueHostRequestsResult,
  VenueOpenMatchResult,
  VenueListingResult,
  VenueListingUpdate,
  VenuePlace,
  VenuePlacesResult,
  VenueQuoteInput,
  VenueQuoteResult,
  VenueOpenMatchCard,
  VenueGuestAnswer,
  VenueOpenMatchJoin,
  VenueOpenMatchUpdate,
  VenueOpenMatchShare,
  VenueOpenMatchInviteResult,
  VenueOpenMatchGroupQuery,
  VenueCreditReserveInput,
  VenueGymVisitInput,
} from "@hooma/contracts/venues";
import { useMemo } from "react";
import { useHoomaFrontend } from "../context";
import { request, type HoomaTransport } from "../http";

const publicRoute = "/api/public/v1/venues";
const memberRoute = "/api/v1/venues";
const idSegment = (id: string) => encodeURIComponent(id);

function queryString(query: Record<string, string | number | readonly string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.size ? `?${params}` : "";
}

function normalizePlace(transport: HoomaTransport, place: VenuePlace): VenuePlace {
  const normalize = (url: string) => (url.startsWith("/api/") ? transport.baseUrl + url : url);
  return {
    ...place,
    imageUrl: place.imageUrl ? normalize(place.imageUrl) : null,
    images: place.images.map((image) => ({ ...image, imageUrl: normalize(image.imageUrl) })),
  };
}

function normalizeListing(transport: HoomaTransport, listing: VenueListing): VenueListing {
  return { ...listing, place: listing.place ? normalizePlace(transport, listing.place) : null };
}

export function createVenuesApi(transport: HoomaTransport) {
  const read = <T>(path: string, signal?: AbortSignal) =>
    request<T>(transport, path, { cache: "no-store", ...(signal ? { signal } : {}) });
  const write = <T>(path: string, method: "POST" | "PATCH", body: unknown) =>
    request<T>(transport, path, { method, body: JSON.stringify(body) });
  const page = (result: VenueBrowseResult): VenueBrowseResult => ({
    ...result,
    listings: result.listings.map((listing) => normalizeListing(transport, listing)),
  });
  return {
    browse: async (query: VenueBrowseQuery, signal?: AbortSignal) =>
      page(await read<VenueBrowseResult>(publicRoute + queryString(query), signal)),
    detail: async (id: string, signal?: AbortSignal) => {
      const { listing } = await read<VenueListingResult>(`${publicRoute}/${idSegment(id)}`, signal);
      return normalizeListing(transport, listing);
    },
    availability: (id: string, query: VenueAvailabilityQuery, signal?: AbortSignal) =>
      read<VenueAvailabilityResult>(
        `${publicRoute}/${idSegment(id)}/availability${queryString(query)}`,
        signal,
      ),
    openMatches: (id: string, signal?: AbortSignal) =>
      read<{ matches: VenueOpenMatchCard[] }>(
        `${publicRoute}/${idSegment(id)}/open-matches`,
        signal,
      ),
    joinedMatches: (signal?: AbortSignal) =>
      read<{ matches: VenueOpenMatchCard[] }>(`${memberRoute}/open-matches/mine`, signal),
    groupOpenMatches: async (group: VenueOpenMatchGroupQuery, signal?: AbortSignal) => {
      const { matches } = await read<{ matches: VenueOpenMatchCard[] }>(
        `${memberRoute}/open-matches/group${queryString(group)}`,
        signal,
      );
      return {
        matches: matches.map((match) => ({
          ...match,
          coverUrl: match.coverUrl?.startsWith("/api/")
            ? transport.baseUrl + match.coverUrl
            : (match.coverUrl ?? null),
        })),
      };
    },
    joinOpenMatch: (id: string, input: VenueOpenMatchJoin) =>
      write<{ match: VenueOpenMatchCard }>(
        `${memberRoute}/open-matches/${idSegment(id)}/join`,
        "POST",
        input,
      ),
    leaveOpenMatch: (id: string) =>
      write<{ left: boolean }>(`${memberRoute}/open-matches/${idSegment(id)}/leave`, "POST", {}),
    updateOpenMatch: (id: string, input: VenueOpenMatchUpdate) =>
      write<VenueBookingResult>(
        `${memberRoute}/bookings/${idSegment(id)}/open-match`,
        "PATCH",
        input,
      ),
    openMatchParticipants: (id: string, signal?: AbortSignal) =>
      read<{ participants: { answers: VenueGuestAnswer[] }[] }>(
        `${memberRoute}/bookings/${idSegment(id)}/open-match/participants`,
        signal,
      ),
    openMatchShares: (id: string, signal?: AbortSignal) =>
      read<{ targets: VenueOpenMatchGroupQuery[] }>(
        `${memberRoute}/bookings/${idSegment(id)}/open-match/shares`,
        signal,
      ),
    inviteToOpenMatch: (id: string, username: string) =>
      write<VenueOpenMatchInviteResult>(
        `${memberRoute}/bookings/${idSegment(id)}/open-match/invites`,
        "POST",
        { username },
      ),
    shareOpenMatch: (id: string, input: VenueOpenMatchShare) =>
      write<{ shared: boolean }>(
        `${memberRoute}/bookings/${idSegment(id)}/open-match/shares`,
        "POST",
        input,
      ),
    availabilityDays: (id: string, query: VenueAvailabilityDaysQuery, signal?: AbortSignal) =>
      read<VenueAvailabilityDaysResult>(
        `${publicRoute}/${idSegment(id)}/availability-days${queryString(query)}`,
        signal,
      ),
    quote: (id: string, input: VenueQuoteInput) =>
      write<VenueQuoteResult>(`${publicRoute}/${idSegment(id)}/quote`, "POST", input),
    places: async (kind: VenueKind, after?: string, signal?: AbortSignal, query?: string) => {
      const result = await read<VenuePlacesResult>(
        `${memberRoute}/places${queryString({ after, kind, query })}`,
        signal,
      );
      return { ...result, places: result.places.map((place) => normalizePlace(transport, place)) };
    },
    placeResources: (
      placeId: string,
      kind: VenueKind,
      signal: AbortSignal,
      editingListingId?: string,
    ) =>
      request<VenuePlaceResourcesResult>(
        transport,
        `${memberRoute}/places/${encodeURIComponent(placeId)}/resources${queryString({ kind, editingListingId })}`,
        { signal },
      ),
    mine: async (after?: string, signal?: AbortSignal) =>
      page(await read<VenueBrowseResult>(`${memberRoute}/mine${queryString({ after })}`, signal)),
    manage: async (id: string, signal?: AbortSignal) => {
      const { listing } = await read<VenueListingResult>(`${memberRoute}/${idSegment(id)}`, signal);
      return normalizeListing(transport, listing);
    },
    create: (input: VenueListingCreate) => write<VenueListingResult>(memberRoute, "POST", input),
    update: (id: string, input: VenueListingUpdate) =>
      write<VenueListingResult>(`${memberRoute}/${idSegment(id)}`, "PATCH", input),
    hostRequests: async (after?: string, signal?: AbortSignal) => {
      const result = await read<VenueHostRequestsResult>(
        `${memberRoute}/hosting${queryString({ after })}`,
        signal,
      );
      return {
        ...result,
        requests: result.requests.map((item) => ({
          ...item,
          listing: normalizeListing(transport, item.listing),
        })),
      };
    },
    hostRequest: async (id: string, signal?: AbortSignal) => {
      const { request: item } = await read<VenueHostRequestResult>(
        `${memberRoute}/hosting/${idSegment(id)}`,
        signal,
      );
      return { ...item, listing: normalizeListing(transport, item.listing) };
    },
    decideHostRequest: (id: string, input: VenueHostDecision) =>
      write<VenueHostRequestResult>(`${memberRoute}/hosting/${idSegment(id)}`, "PATCH", input),
    openMatch: (id: string, signal?: AbortSignal) =>
      read<VenueOpenMatchResult>(`${memberRoute}/open-matches/${idSegment(id)}`, signal),
    book: (id: string, input: VenueBookingInput) =>
      write<VenueBookingResult>(`${memberRoute}/${idSegment(id)}/bookings`, "POST", input),
    bookings: (query: VenueBookingQuery, signal?: AbortSignal) =>
      read<VenueBookingsResult>(`${memberRoute}/bookings${queryString(query)}`, signal),
    booking: (id: string, signal?: AbortSignal) =>
      read<VenueBookingDetailResult>(`${memberRoute}/bookings/${idSegment(id)}`, signal),
    creditAvailability: (id: string, date: string, signal?: AbortSignal) =>
      read<VenueAvailabilityResult>(
        `${memberRoute}/bookings/${idSegment(id)}/credit-availability${queryString({ date })}`,
        signal,
      ),
    reserveClassCredit: (id: string, input: VenueCreditReserveInput) =>
      write<VenueBookingResult>(
        `${memberRoute}/bookings/${idSegment(id)}/credit-reservations`,
        "POST",
        input,
      ),
    recordGymVisit: (id: string, input: VenueGymVisitInput) =>
      write<VenueBookingResult>(
        `${memberRoute}/bookings/${idSegment(id)}/gym-visits`,
        "POST",
        input,
      ),
    previewBookingExtension: (
      id: string,
      input: VenueExtensionPreviewInput,
      signal?: AbortSignal,
    ) =>
      read<VenueExtensionPreview>(
        `${memberRoute}/bookings/${idSegment(id)}/extension-preview${queryString(input)}`,
        signal,
      ),
    requestBookingChange: (id: string, input: VenueBookingRequestInput) =>
      write<VenueBookingResult>(`${memberRoute}/bookings/${idSegment(id)}/requests`, "POST", input),
    decideBookingChange: (id: string, changeId: string, input: VenueBookingRequestUpdate) =>
      write<VenueBookingResult>(
        `${memberRoute}/bookings/${idSegment(id)}/requests/${idSegment(changeId)}`,
        "PATCH",
        input,
      ),
    updateBooking: (id: string, input: VenueBookingUpdate) =>
      write<VenueBookingResult>(`${memberRoute}/bookings/${idSegment(id)}`, "PATCH", input),
  };
}

export function useVenuesApi() {
  const { transport } = useHoomaFrontend();
  return useMemo(() => createVenuesApi(transport), [transport]);
}
