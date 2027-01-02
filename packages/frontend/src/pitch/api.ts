import type {
  PitchApplicationInput,
  PitchAwaitingSummary,
  PitchBookingHistoryQuery,
  PitchPlaceBookingQuery,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchBookingSummary,
  PitchAvailabilitySearchQuery,
  PitchAvailabilitySearchResult,
  PitchAvailabilityWatchCreateInput,
  PitchAvailabilityWatchSummary,
  PitchListingEditorState,
  PitchListingDetails,
  PitchListingSummaryUpdateInput,
  PitchOwnerCalendarDay,
  PitchOwnerCalendarMonth,
  PitchPublicCalendarMonth,
  PitchPublicCalendarSchedule,
  PitchManagementState,
  PitchPlaceSuggestionInput,
  PitchPlaceSuggestionResult,
  PitchResourceCreateInput,
  PitchResourceScheduleEntry,
  PitchResourceScheduleSummary,
  PitchResourceSummary,
  PitchResourceUpdateInput,
  PitchResourcePricingSummary,
  PitchResourcePricingUpdateInput,
  PitchBookingCancelInput,
  PitchBookingShareCreated,
  PitchShareStatus,
  PitchBookingShareTargets,
  PitchBoardTargetType,
  PitchGroupBookingCards,
  PitchProposalPromoted,
  PitchProposalRsvpStatus,
  PitchShareTarget,
  PitchShareTargetType,
  PitchSharedBooking,
  PitchBookingCreateInput,
  PitchCustomerStanding,
  PitchScheduleBlockCreateInput,
  PitchScheduleBlockSummary,
  PitchRentalQuoteRequest,
  PitchRentalQuote,
  PublicPitch,
} from "@hooma/contracts/pitch";
import {
  PITCH_BOOKING_PRICE_CHANGED_CODE,
  PITCH_BOOKING_QUOTE_REQUIRED_CODE,
  pitchBoardBookingCardsSchema,
  pitchRentalQuoteSchema,
} from "@hooma/contracts/pitch";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { HoomaApiError, request, type HoomaTransport } from "../http";
import { normalizePlaceMedia } from "../places/api";

function groupBookingCardsPath(targetType: PitchShareTargetType, targetId: string) {
  return `/api/v1/pitch/share-targets/${targetType.toLowerCase()}/${encodeURIComponent(targetId)}/bookings`;
}

function bookingHistorySearch(query: Partial<PitchPlaceBookingQuery>): string {
  const params = new URLSearchParams();
  if (query.view) params.set("view", query.view);
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  const suffix = params.toString();
  return suffix ? `?${suffix}` : "";
}

async function readRentalQuote(
  transport: HoomaTransport,
  placeId: string,
  resourceId: string,
  input: PitchRentalQuoteRequest,
): Promise<PitchRentalQuote> {
  const response = await request<unknown>(
    transport,
    `/api/public/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/quote`,
    { method: "POST", body: JSON.stringify(input) },
  );
  const parsed = pitchRentalQuoteSchema.safeParse(response);
  if (!parsed.success) {
    throw new HoomaApiError(
      "Invalid reservation quote. Please try again.",
      502,
      "PITCH_QUOTE_INVALID",
    );
  }
  try {
    // Reject an unusable zone before rendering dates in the customer reservation sheet.
    new Intl.DateTimeFormat("en", { timeZone: parsed.data.timeZone });
  } catch {
    throw new HoomaApiError(
      "Invalid reservation quote. Please try again.",
      502,
      "PITCH_QUOTE_INVALID",
    );
  }
  return parsed.data;
}

export function createPitchApi(transport: HoomaTransport) {
  return {
    directionsVenue: (placeId: string, signal: AbortSignal) =>
      request<DirectionsVenue | null>(
        transport,
        `/api/public/v1/pitch/${encodeURIComponent(placeId)}/directions-venue`,
        { signal },
      ),
    drivingDirections: (placeId: string, origin: GeographicCoordinates, signal: AbortSignal) =>
      request<DrivingDirectionsResult>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/driving-directions`,
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    searchAvailability: (query: PitchAvailabilitySearchQuery) => {
      const isCoordinateSearch =
        query.lat !== undefined || query.lng !== undefined || query.radiusKm !== undefined;
      if (isCoordinateSearch) {
        return request<PitchAvailabilitySearchResult>(transport, "/api/public/v1/pitch/search", {
          method: "POST",
          body: JSON.stringify(query),
          cache: "no-store",
          headers: { "cache-control": "no-store" },
        });
      }
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
      }
      return request<PitchAvailabilitySearchResult>(
        transport,
        `/api/public/v1/pitch/search?${params.toString()}`,
      );
    },
    list: async (signal?: AbortSignal, submissionOrigin?: PlaceSubmissionOrigin) =>
      (
        await request<PublicPitch[]>(
          transport,
          submissionOrigin
            ? `/api/public/v1/pitch?submissionOrigin=${encodeURIComponent(submissionOrigin)}`
            : "/api/public/v1/pitch",
          signal ? { signal } : undefined,
        )
      ).map((pitch) => ({
        ...pitch,
        place: normalizePlaceMedia(transport, pitch.place),
      })),
    get: async (placeId: string) => {
      const pitch = await request<PublicPitch>(
        transport,
        `/api/public/v1/pitch/${encodeURIComponent(placeId)}`,
      );
      return { ...pitch, place: normalizePlaceMedia(transport, pitch.place) };
    },
    getListingEditor: async (placeId: string) => {
      const editor = await request<PitchListingEditorState>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/listing-editor`,
      );
      return { ...editor, place: normalizePlaceMedia(transport, editor.place) };
    },
    updateListingSummary: (placeId: string, input: PitchListingSummaryUpdateInput) =>
      request<{
        summary: string;
        listingDetails: PitchListingDetails | null;
      }>(transport, `/api/v1/pitch/${encodeURIComponent(placeId)}/listing-summary`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    getRentalQuote: (placeId: string, resourceId: string, input: PitchRentalQuoteRequest) =>
      readRentalQuote(transport, placeId, resourceId, input),
    getPublicCalendarMonth: (placeId: string, resourceId: string, month: string) =>
      request<PitchPublicCalendarMonth>(
        transport,
        `/api/public/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/calendar/month?month=${encodeURIComponent(month)}`,
      ),
    getPublicCalendarDay: (placeId: string, resourceId: string, date: string) =>
      request<PitchPublicCalendarSchedule>(
        transport,
        `/api/public/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/calendar/day?date=${encodeURIComponent(date)}`,
      ),
    createBooking: async (placeId: string, resourceId: string, input: PitchBookingCreateInput) => {
      try {
        return await request<PitchBookingSummary>(
          transport,
          `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/bookings`,
          { method: "POST", body: JSON.stringify(input) },
        );
      } catch (error) {
        if (
          error instanceof HoomaApiError &&
          (error.code === PITCH_BOOKING_PRICE_CHANGED_CODE ||
            error.code === PITCH_BOOKING_QUOTE_REQUIRED_CODE)
        ) {
          const quote = await readRentalQuote(transport, placeId, resourceId, {
            startsAt: input.startsAt,
            durationMinutes: input.durationMinutes,
          });
          return { kind: "PRICE_CHANGED" as const, quote };
        }
        throw error;
      }
    },
    suggestPlace: async (input: PitchPlaceSuggestionInput) => {
      const result = await request<PitchPlaceSuggestionResult>(
        transport,
        "/api/v1/pitch/suggestions",
        { method: "POST", body: JSON.stringify(input) },
      );
      return { ...result, place: normalizePlaceMedia(transport, result.place) };
    },
    manage: async (placeId: string) => {
      const state = await request<PitchManagementState>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/manage`,
      );
      return { ...state, place: normalizePlaceMedia(transport, state.place) };
    },
    submitRevision: (placeId: string, input: PitchApplicationInput) =>
      request<{ id: string; status: string }>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/applications`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    listResources: (placeId: string) =>
      request<PitchResourceSummary[]>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources`,
      ),
    listSchedule: (placeId: string, resourceId: string) =>
      request<PitchResourceScheduleSummary[]>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/schedule`,
      ),
    replaceSchedule: (
      placeId: string,
      resourceId: string,
      entries: readonly PitchResourceScheduleEntry[],
    ) =>
      request<PitchResourceScheduleSummary[]>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/schedule`,
        { method: "PUT", body: JSON.stringify(entries) },
      ),
    createResource: (placeId: string, input: PitchResourceCreateInput) =>
      request<PitchResourceSummary>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    updateResource: (placeId: string, resourceId: string, input: PitchResourceUpdateInput) =>
      request<PitchResourceSummary>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}`,
        { method: "PATCH", body: JSON.stringify(input) },
      ),
    archiveResource: (placeId: string, resourceId: string) =>
      request<PitchResourceSummary>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}`,
        { method: "DELETE" },
      ),
    getResourcePricing: (placeId: string, resourceId: string) =>
      request<PitchResourcePricingSummary>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/rates`,
      ),
    updateResourcePricing: (
      placeId: string,
      resourceId: string,
      input: PitchResourcePricingUpdateInput,
    ) =>
      request<PitchResourcePricingSummary>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/rates`,
        { method: "PUT", body: JSON.stringify(input) },
      ),
    listMyBookings: (query: Partial<PitchBookingHistoryQuery> = {}) =>
      request<PitchBookingReadPage>(
        transport,
        `/api/v1/pitch/bookings/mine${bookingHistorySearch(query)}`,
      ),
    countAwaitingBookings: (placeId: string) =>
      request<PitchAwaitingSummary>(
        transport,
        `/api/v1/pitch/places/${encodeURIComponent(placeId)}/bookings/awaiting-count`,
      ),
    listPlaceBookings: (placeId: string, query: Partial<PitchPlaceBookingQuery> = {}) =>
      request<PitchBookingReadPage>(
        transport,
        `/api/v1/pitch/places/${encodeURIComponent(placeId)}/bookings${bookingHistorySearch(query)}`,
      ),
    getCustomerStanding: () =>
      request<PitchCustomerStanding>(transport, "/api/v1/pitch/bookings/standing"),
    getBooking: (bookingId: string) =>
      request<PitchBookingReadItem>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}`,
      ),
    createBookingShare: (bookingId: string) =>
      request<PitchBookingShareCreated>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share`,
        { method: "POST" },
      ),
    revokeBookingShare: (bookingId: string) =>
      request<unknown>(transport, `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share`, {
        method: "DELETE",
      }),
    getBookingShareStatus: (bookingId: string) =>
      request<PitchShareStatus>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share`,
      ),
    listBookingShareTargets: (bookingId: string) =>
      request<PitchBookingShareTargets>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share-targets`,
      ),
    shareBookingWithGroup: (bookingId: string, target: PitchShareTarget) =>
      request<PitchBookingShareTargets>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share-targets`,
        { method: "POST", body: JSON.stringify(target) },
      ),
    stopSharingBookingWithGroup: (bookingId: string, target: PitchShareTarget) =>
      request<PitchBookingShareTargets>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/share-targets`,
        { method: "DELETE", body: JSON.stringify(target) },
      ),
    listGroupBookingCards: (targetType: PitchShareTargetType, targetId: string) =>
      request<PitchGroupBookingCards>(transport, groupBookingCardsPath(targetType, targetId)),
    listBoardBookingCards: (
      targetType: PitchBoardTargetType,
      targetId: string,
      signal?: AbortSignal,
    ) =>
      request<unknown>(transport, `${groupBookingCardsPath(targetType, targetId)}?view=board`, {
        signal: signal ?? null,
      }).then((body) => pitchBoardBookingCardsSchema.parse(body)),
    pinGroupBookingCard: (targetType: PitchShareTargetType, targetId: string, cardId: string) =>
      request<void>(
        transport,
        `/api/v1/pitch/share-targets/${targetType.toLowerCase()}/${encodeURIComponent(targetId)}/bookings/${encodeURIComponent(cardId)}/pin`,
        { method: "PUT" },
      ),
    unpinGroupBookingCard: (targetType: PitchShareTargetType, targetId: string, cardId: string) =>
      request<void>(
        transport,
        `/api/v1/pitch/share-targets/${targetType.toLowerCase()}/${encodeURIComponent(targetId)}/bookings/${encodeURIComponent(cardId)}/pin`,
        { method: "DELETE" },
      ),
    answerProposal: (athletesId: string, cardId: string, status: PitchProposalRsvpStatus) =>
      request<void>(
        transport,
        `/api/v1/pitch/share-targets/athletes/${encodeURIComponent(athletesId)}/bookings/${encodeURIComponent(cardId)}/rsvp`,
        { method: "PUT", body: JSON.stringify({ status }) },
      ),
    promoteProposal: (athletesId: string, cardId: string) =>
      request<PitchProposalPromoted>(
        transport,
        `/api/v1/pitch/share-targets/athletes/${encodeURIComponent(athletesId)}/bookings/${encodeURIComponent(cardId)}/calendar`,
        { method: "POST" },
      ),
    getSharedBooking: (token: string) =>
      request<PitchSharedBooking>(
        transport,
        `/api/public/v1/pitch/shares/${encodeURIComponent(token)}`,
      ),
    confirmBooking: (bookingId: string) =>
      request<{ readonly kind: "CONFIRMED" }>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/confirmation`,
        { method: "POST" },
      ),
    cancelBooking: (bookingId: string, input: PitchBookingCancelInput = {}) =>
      request<{ readonly kind: "CANCELLED" }>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/cancellation`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    markNoShow: (bookingId: string) =>
      request<{ readonly kind: "NO_SHOW_RECORDED" }>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/no-show`,
        { method: "POST" },
      ),
    withdrawNoShow: (bookingId: string) =>
      request<{ readonly kind: "NO_SHOW_WITHDRAWN" }>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/no-show`,
        { method: "DELETE" },
      ),
    confirmPaymentReceipt: (bookingId: string) =>
      request<{ readonly kind: "CONFIRMED" | "ALREADY_PAID" }>(
        transport,
        `/api/v1/pitch/bookings/${encodeURIComponent(bookingId)}/payment-confirmation`,
        { method: "POST" },
      ),
    getOwnerCalendarMonth: (placeId: string, resourceId: string, month: string) =>
      request<PitchOwnerCalendarMonth>(
        transport,
        `/api/v1/pitch/places/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/calendar/month?month=${encodeURIComponent(month)}`,
      ),
    getOwnerCalendarDay: (
      placeId: string,
      resourceId: string,
      date: string,
      signal?: AbortSignal,
    ) =>
      request<PitchOwnerCalendarDay>(
        transport,
        `/api/v1/pitch/places/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/calendar/day?date=${encodeURIComponent(date)}`,
        signal ? { signal } : undefined,
      ),
    createAvailabilityWatch: (
      placeId: string,
      resourceId: string,
      input: PitchAvailabilityWatchCreateInput,
    ) =>
      request<{
        readonly kind: "CREATED" | "IDEMPOTENT";
        readonly watch: PitchAvailabilityWatchSummary;
      }>(
        transport,
        `/api/v1/pitch/places/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/availability-watches`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    cancelAvailabilityWatch: (watchId: string) =>
      request<{ readonly kind: "CANCELLED" | "ALREADY_CLOSED" }>(
        transport,
        `/api/v1/pitch/availability-watches/${encodeURIComponent(watchId)}`,
        { method: "DELETE" },
      ),
    createScheduleBlock: (
      placeId: string,
      resourceId: string,
      input: PitchScheduleBlockCreateInput,
    ) =>
      request<readonly PitchScheduleBlockSummary[]>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/blocks`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    cancelScheduleBlock: (placeId: string, resourceId: string, blockId: string) =>
      request<readonly PitchScheduleBlockSummary[]>(
        transport,
        `/api/v1/pitch/${encodeURIComponent(placeId)}/resources/${encodeURIComponent(resourceId)}/blocks/${encodeURIComponent(blockId)}`,
        { method: "DELETE" },
      ),
  };
}

export type PitchApi = ReturnType<typeof createPitchApi>;
