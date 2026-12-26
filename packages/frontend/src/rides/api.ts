import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import {
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  rideCommunityBoardWithOffersSchema,
} from "@hooma/contracts/rides";
import type {
  PublicRideOffer,
  RideCommunityKind,
  RideCommunityTargets,
  PublicRideMapLocation,
  RideDriverProfileMine,
  RideDriverRegistration,
  RideDriverRegistrationDraft,
  RideDriverRegistrationComplete,
  RideDriverRegistrationSlot,
  RideDriverProfileResponse,
  RideDriverProfileCard,
  RideDriverVehicleInput,
  PublicRideOfferList,
  PublicRideRequest,
  PublicRideRequestList,
  RideMeetingPoint,
  RideMeetingPointInput,
  RideMine,
  RideContext,
  RideOfferCreateInput,
  RideOfferForOwner,
  RideOfferUpdateInput,
  RideParticipation,
  RideParticipationRequestInput,
  RideStop,
  RideRequestCommunityFeed,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestUpdateInput,
  RidePrivateLocation,
  RideLocationSearchResult,
  RidePlannedRouteResult,
  RideDriverCard,
  RideDriverCardContext,
  RideDriverReportInput,
} from "@hooma/contracts/rides";
import type {
  RideMineResponseList,
  RideRequestResponse,
  RideRequestResponseListForOwner,
  RideRequestResponseState,
} from "@hooma/contracts/ride-request-responses";
import { request, requestBlob, type HoomaTransport } from "../http";

export type {
  PublicRideOffer,
  PublicRideRequest,
  RideMeetingPoint,
  RideMine,
  RideOfferCreateInput,
  RideOfferForOwner,
  RideOfferUpdateInput,
  RideParticipation,
  RideRequestCommunityFeed,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestUpdateInput,
};
export type {
  RideMineResponse,
  RideMineResponseList,
  RideRequestResponse,
  RideRequestResponseForOwner,
  RideRequestResponseListForOwner,
  RideRequestResponseState,
} from "@hooma/contracts/ride-request-responses";

export type RideListQuery = {
  readonly cursor?: string;
  readonly context?: RideContext;
  readonly eventId?: string;
  readonly destinationPlaceId?: string;
  /** Offers whose public destination is around this point. */
  readonly near?: GeographicCoordinates;
  readonly from?: string;
  readonly limit?: number;
};

export type RideMineQuery = {
  readonly limit?: number;
  readonly offerCursor?: string;
  readonly requestCursor?: string;
  readonly participationCursor?: string;
  /** Only live accepted Rides (a MATCHED driver-selection Request). */
  readonly selection?: "active";
};

export type RideMineResponseQuery = {
  readonly limit?: number;
  readonly responseCursor?: string;
  /** Only this driver's live accepted Rides. */
  readonly selection?: "active";
};

export type RideVehiclePhotoMetadata = {
  readonly id: string;
  readonly rideOfferId: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

function listPath(kind: "offers" | "requests", query: RideListQuery = {}): string {
  const params = new URLSearchParams({ limit: String(query.limit ?? 20) });
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.context) params.set("context", query.context);
  if (query.eventId) params.set("eventId", query.eventId);
  if (query.destinationPlaceId) params.set("destinationPlaceId", query.destinationPlaceId);
  if (query.near) params.set("near", `${query.near.latitude},${query.near.longitude}`);
  if (query.from) params.set("from", query.from);
  return `/api/public/v1/rides/${kind}?${params.toString()}`;
}

function minePath(query: RideMineQuery = {}): string {
  const params = new URLSearchParams({ limit: String(query.limit ?? 20) });
  if (query.offerCursor) params.set("offerCursor", query.offerCursor);
  if (query.requestCursor) params.set("requestCursor", query.requestCursor);
  if (query.participationCursor) params.set("participationCursor", query.participationCursor);
  if (query.selection) params.set("selection", query.selection);
  return ridePath(`/mine?${params.toString()}`);
}

/** A Ride's public destination for directions: an Offer or a Request. */
export type RideDirectionsTarget = { readonly kind: "offer" | "request"; readonly id: string };

function ridePath(path: string): string {
  return `/api/v1/rides${path}`;
}

function publicRidePath(path: string): string {
  return `/api/public/v1/rides${path}`;
}

export function createRideApi(transport: HoomaTransport) {
  return {
    searchLocations: (query: string) =>
      request<RideLocationSearchResult[]>(transport, ridePath("/locations/search"), {
        method: "POST",
        body: JSON.stringify({ query }),
      }),
    reverseLocation: (latitude: number, longitude: number) =>
      request<RidePrivateLocation | null>(transport, ridePath("/locations/reverse"), {
        method: "POST",
        body: JSON.stringify({ latitude, longitude }),
      }),
    listOffers: (query?: RideListQuery, signal?: AbortSignal) =>
      request<PublicRideOfferList>(
        transport,
        listPath("offers", query),
        signal ? { signal } : undefined,
      ),
    getOffer: (offerId: string) =>
      request<PublicRideOffer>(transport, publicRidePath(`/offers/${encodeURIComponent(offerId)}`)),
    getOfferMapLocation: (offerId: string) =>
      request<PublicRideMapLocation | null>(
        transport,
        publicRidePath(`/offers/${encodeURIComponent(offerId)}/map-location`),
      ),
    directionsVenue: (target: RideDirectionsTarget, signal: AbortSignal) =>
      request<DirectionsVenue | null>(
        transport,
        publicRidePath(`/${target.kind}s/${encodeURIComponent(target.id)}/directions-venue`),
        signal ? { signal } : {},
      ),
    drivingDirections: (
      target: RideDirectionsTarget,
      origin: GeographicCoordinates,
      signal: AbortSignal,
    ) =>
      request<DrivingDirectionsResult>(
        transport,
        ridePath(`/${target.kind}s/${encodeURIComponent(target.id)}/driving-directions`),
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    /** The selected driver's own shared pickup as a venue; 404 once the share or selection ends. */
    sharedPickupDirectionsVenue: (rideRequestId: string, signal: AbortSignal) =>
      request<DirectionsVenue>(
        transport,
        ridePath(`/requests/${encodeURIComponent(rideRequestId)}/shared-pickup/directions`),
        signal ? { signal } : {},
      ),
    sharedPickupDrivingDirections: (
      rideRequestId: string,
      origin: GeographicCoordinates,
      signal: AbortSignal,
    ) =>
      request<DrivingDirectionsResult>(
        transport,
        ridePath(`/requests/${encodeURIComponent(rideRequestId)}/shared-pickup/directions`),
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    /** The viewer's own participation meeting point as a venue; refused once access ends. */
    meetingPointDirectionsVenue: (participationId: string, signal: AbortSignal) =>
      request<DirectionsVenue>(
        transport,
        ridePath(`/participations/${encodeURIComponent(participationId)}/meeting-point/directions`),
        { signal },
      ),
    meetingPointDrivingDirections: (
      participationId: string,
      origin: GeographicCoordinates,
      signal: AbortSignal,
    ) =>
      request<DrivingDirectionsResult>(
        transport,
        ridePath(`/participations/${encodeURIComponent(participationId)}/meeting-point/directions`),
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    /** The Offer owner's own planned route (saved origin to public destination); owner only. */
    plannedRoute: (rideOfferId: string, signal: AbortSignal) =>
      request<RidePlannedRouteResult>(
        transport,
        ridePath(`/offers/${encodeURIComponent(rideOfferId)}/planned-route`),
        { method: "POST", signal },
      ),
    getMyRides: (query?: RideMineQuery) => request<RideMine>(transport, minePath(query)),
    getDriverRegistration: (signal?: AbortSignal) =>
      request<RideDriverRegistration>(transport, ridePath("/driver-profile/registration"), {
        ...(signal ? { signal } : {}),
      }),
    getDriverCard: (context: RideDriverCardContext, signal?: AbortSignal) => {
      const id =
        context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId;
      return request<RideDriverCard>(
        transport,
        ridePath(`/driver-card/${context.kind}/${encodeURIComponent(id)}`),
        signal ? { signal } : {},
      );
    },
    reportDriver: (
      context: RideDriverCardContext,
      input: RideDriverReportInput,
      signal?: AbortSignal,
    ) => {
      const id =
        context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId;
      return request<{ status: "SUBMITTED" | "ALREADY_SUBMITTED" }>(
        transport,
        ridePath(`/driver-card/${context.kind}/${encodeURIComponent(id)}/reports`),
        { method: "POST", body: JSON.stringify(input), ...(signal ? { signal } : {}) },
      );
    },
    saveDriverRegistrationDraft: (input: RideDriverRegistrationDraft) =>
      request<RideDriverRegistration>(transport, ridePath("/driver-profile/registration/draft"), {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    completeDriverRegistration: (input: RideDriverRegistrationComplete) =>
      request<RideDriverRegistration>(
        transport,
        ridePath("/driver-profile/registration/complete"),
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    setDriverDisplayConsent: (accepted: boolean) =>
      request<RideDriverRegistration>(
        transport,
        ridePath("/driver-profile/registration/display-policy"),
        accepted
          ? {
              method: "PUT",
              body: JSON.stringify({ version: RIDE_DRIVER_DISPLAY_POLICY_VERSION }),
            }
          : { method: "DELETE" },
      ),
    uploadDriverRegistrationPhoto: (slot: RideDriverRegistrationSlot, file: File) =>
      request<RideDriverRegistration>(
        transport,
        ridePath(`/driver-profile/registration/photos/${slot}`),
        {
          method: "POST",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        },
      ),
    getDriverRegistrationPhoto: (slot: RideDriverRegistrationSlot, signal: AbortSignal) =>
      requestBlob(transport, ridePath(`/driver-profile/registration/photos/${slot}`), { signal }),
    getDriverProfile: () => request<RideDriverProfileMine>(transport, ridePath("/driver-profile")),
    /** The Driver Card on a member's Passport; signed-out visitors get the public version. */
    getProfileDriverCard: async (username: string, signedIn: boolean, signal: AbortSignal) => {
      const path = `/drivers/${encodeURIComponent(username)}/card`;
      const { card } = await request<RideDriverProfileCard>(
        transport,
        signedIn ? ridePath(path) : publicRidePath(path),
        { signal },
      );
      return card;
    },
    saveDriverProfile: (input: RideDriverVehicleInput) =>
      request<RideDriverProfileResponse>(transport, ridePath("/driver-profile"), {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    deleteDriverProfile: () =>
      request<Record<string, never>>(transport, ridePath("/driver-profile"), { method: "DELETE" }),
    uploadDriverProfilePhoto: (file: File) =>
      request<RideDriverProfileResponse>(transport, ridePath("/driver-profile/photo"), {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      }),
    deleteDriverProfilePhoto: () =>
      request<Record<string, never>>(transport, ridePath("/driver-profile/photo"), {
        method: "DELETE",
      }),
    getDriverProfilePhoto: () => requestBlob(transport, ridePath("/driver-profile/photo")),
    manageOffer: (offerId: string) =>
      request<RideOfferForOwner>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/manage`),
      ),
    getPrivateOfferOrigin: (offerId: string) =>
      request<RidePrivateLocation>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/origin`),
      ),
    getAuthorizedOfferHistory: (offerId: string) =>
      request<PublicRideOffer>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/history`),
      ),
    createOffer: (input: RideOfferCreateInput) =>
      request<RideOfferForOwner>(transport, ridePath("/offers"), {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateOffer: (offerId: string, input: RideOfferUpdateInput) =>
      request<RideOfferForOwner>(transport, ridePath(`/offers/${encodeURIComponent(offerId)}`), {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    cancelOffer: (offerId: string) =>
      request<RideOfferForOwner>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/cancel`),
        { method: "POST" },
      ),
    departOffer: (offerId: string) =>
      request<RideOfferForOwner>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/depart`),
        {
          method: "POST",
        },
      ),
    completeOffer: (offerId: string, options: { readonly early?: boolean } = {}) =>
      request<RideOfferForOwner>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/complete`),
        {
          method: "POST",
          ...(options.early ? { body: JSON.stringify({ early: true }) } : {}),
        },
      ),
    /** The Offer's stops with their points: the driver and accepted passengers only. */
    offerStops: (offerId: string, signal?: AbortSignal) =>
      request<{ items: RideStop[] }>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/stops`),
        signal ? { signal } : undefined,
      ),
    requestParticipation: (offerId: string, input: RideParticipationRequestInput) =>
      request<RideParticipation>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/participations`),
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    getMyParticipation: (offerId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/participations/me`),
      ),
    acceptParticipation: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/accept`,
        ),
        { method: "POST" },
      ),
    rejectParticipation: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/reject`,
        ),
        { method: "POST" },
      ),
    cancelParticipation: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/cancel`,
        ),
        { method: "POST" },
      ),
    completeJourney: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/complete`,
        ),
        { method: "POST" },
      ),
    confirmPickup: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/pickup`,
        ),
        { method: "POST" },
      ),
    clearPickup: (offerId: string, participationId: string) =>
      request<RideParticipation>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/pickup`,
        ),
        { method: "DELETE" },
      ),
    setMeetingPoint: (offerId: string, participationId: string, input: RideMeetingPointInput) =>
      request<RideMeetingPoint>(
        transport,
        ridePath(
          `/offers/${encodeURIComponent(offerId)}/participations/${encodeURIComponent(
            participationId,
          )}/meeting-point`,
        ),
        {
          method: "PUT",
          body: JSON.stringify(input),
        },
      ),
    getMeetingPoint: (participationId: string) =>
      request<RideMeetingPoint>(
        transport,
        ridePath(`/participations/${encodeURIComponent(participationId)}/meeting-point`),
      ),
    replaceOfferVehiclePhoto: (offerId: string, file: File) =>
      request<RideVehiclePhotoMetadata>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/photo`),
        {
          method: "PUT",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        },
      ),
    copyDefaultVehiclePhotoToOffer: (offerId: string) =>
      request<{ copied: true }>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/photo/from-default-vehicle`),
        { method: "POST" },
      ),
    deleteOfferVehiclePhoto: (offerId: string) =>
      request<Record<string, never>>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/photo`),
        { method: "DELETE" },
      ),
    offerPhotoUrl: (offerId: string) =>
      `${transport.baseUrl}${publicRidePath(`/offers/${encodeURIComponent(offerId)}/photo`)}`,
    authorizedOfferPhotoUrl: (offerId: string) =>
      `${transport.baseUrl}${ridePath(`/offers/${encodeURIComponent(offerId)}/photo`)}`,
    getAuthorizedOfferPhoto: (offerId: string) =>
      requestBlob(transport, ridePath(`/offers/${encodeURIComponent(offerId)}/photo`)),
    offerMapPreviewUrl: (offerId: string) =>
      `${transport.baseUrl}${publicRidePath(`/offers/${encodeURIComponent(offerId)}/map`)}`,
    listRequests: (query?: RideListQuery, signal?: AbortSignal) =>
      request<PublicRideRequestList>(
        transport,
        listPath("requests", query),
        signal ? { signal } : undefined,
      ),
    listCommunityRequests: (communityId: string, query?: RideListQuery) =>
      request<RideRequestCommunityFeed>(
        transport,
        ridePath(
          `/communities/${encodeURIComponent(communityId)}/requests?${new URLSearchParams({
            limit: String(query?.limit ?? 20),
            ...(query?.cursor ? { cursor: query.cursor } : {}),
          }).toString()}`,
        ),
      ),
    getOfferCommunityTargets: (offerId: string, signal: AbortSignal) =>
      request<
        RideCommunityTargets & { communities: { id: string; name: string; kind?: "ATHLETES" }[] }
      >(transport, ridePath(`/offers/${encodeURIComponent(offerId)}/communities`), { signal }),
    setOfferCommunityTargets: (
      offerId: string,
      targets: RideCommunityTargets,
      signal: AbortSignal,
    ) =>
      request<RideCommunityTargets>(
        transport,
        ridePath(`/offers/${encodeURIComponent(offerId)}/communities`),
        { method: "PUT", body: JSON.stringify(targets), signal },
      ),
    listCommunityBoardRequests: (
      communityId: string,
      signal?: AbortSignal,
      kind?: RideCommunityKind,
    ) =>
      request<unknown>(
        transport,
        ridePath(
          `/communities/${encodeURIComponent(communityId)}/requests?view=board${kind === "ATHLETES" ? "&kind=ATHLETES" : ""}`,
        ),
        { signal: signal ?? null },
      ).then((body) => rideCommunityBoardWithOffersSchema.parse(body)),
    getCommunityRequest: (
      communityId: string,
      requestId: string,
      signal?: AbortSignal,
      kind?: RideCommunityKind,
    ) =>
      request<PublicRideRequest>(
        transport,
        ridePath(
          `/communities/${encodeURIComponent(communityId)}/requests/${encodeURIComponent(requestId)}${kind === "ATHLETES" ? "?kind=ATHLETES" : ""}`,
        ),
        { signal: signal ?? null },
      ),
    getRequest: (requestId: string, signal?: AbortSignal) =>
      request<PublicRideRequest>(
        transport,
        publicRidePath(`/requests/${encodeURIComponent(requestId)}`),
        { signal: signal ?? null },
      ),
    /** An open Request that asks the signed-in driver, and only them. */
    getInvitedRequest: (requestId: string, signal?: AbortSignal) =>
      request<PublicRideRequest>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/invitation`),
        { signal: signal ?? null },
      ),
    manageRequest: (requestId: string, signal?: AbortSignal) =>
      request<RideRequestForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/manage`),
        { signal: signal ?? null },
      ),
    createRequest: (input: RideRequestCreateInput) =>
      request<RideRequestForOwner>(transport, ridePath("/requests"), {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateRequest: (requestId: string, input: RideRequestUpdateInput) =>
      request<RideRequestForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}`),
        { method: "PATCH", body: JSON.stringify(input) },
      ),
    cancelRequest: (requestId: string) =>
      request<RideRequestForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/cancel`),
        { method: "POST" },
      ),
    matchRequest: (requestId: string) =>
      request<RideRequestForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/match`),
        {
          method: "POST",
        },
      ),
    completeRequest: (requestId: string) =>
      request<RideRequestForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/complete`),
        {
          method: "POST",
        },
      ),
    respondToRequest: (requestId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/responses`),
        { method: "POST" },
      ),
    getMyRequestResponse: (requestId: string) =>
      request<RideRequestResponseState>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/responses/me`),
      ),
    listRequestResponses: (requestId: string, cursor?: string) => {
      const params = new URLSearchParams({ limit: "20" });
      if (cursor) params.set("cursor", cursor);
      return request<RideRequestResponseListForOwner>(
        transport,
        ridePath(`/requests/${encodeURIComponent(requestId)}/responses?${params.toString()}`),
      );
    },
    acceptRequestResponse: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/accept`,
        ),
        { method: "POST" },
      ),
    shareRequestMeetingPoint: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/meeting-point-share`,
        ),
        { method: "PUT" },
      ),
    revokeRequestMeetingPoint: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/meeting-point-share`,
        ),
        { method: "DELETE" },
      ),
    confirmRequestPickup: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/pickup`,
        ),
        { method: "POST" },
      ),
    clearRequestPickup: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/pickup`,
        ),
        { method: "DELETE" },
      ),
    rejectRequestResponse: (requestId: string, responseId: string) =>
      request<RideRequestResponse>(
        transport,
        ridePath(
          `/requests/${encodeURIComponent(requestId)}/responses/${encodeURIComponent(responseId)}/reject`,
        ),
        { method: "POST" },
      ),
    getMyRequestResponses: (query: RideMineResponseQuery = {}) => {
      const params = new URLSearchParams({ limit: String(query.limit ?? 20) });
      if (query.responseCursor) params.set("responseCursor", query.responseCursor);
      if (query.selection) params.set("selection", query.selection);
      return request<RideMineResponseList>(
        transport,
        ridePath(`/mine/responses?${params.toString()}`),
      );
    },
  };
}
